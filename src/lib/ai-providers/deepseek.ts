/**
 * DeepSeek プロバイダー実装 (OpenAI SDK互換)
 */
import OpenAI from 'openai';
import type { AIProvider, ChatMessage } from './types';
import { withRetry } from './retry';

export class DeepSeekProvider implements AIProvider {
  private client: OpenAI;
  private model: string;

  constructor(apiKey: string, model: string) {
    if (!apiKey) throw new Error('DeepSeek APIキーが設定されていません');
    this.client = new OpenAI({
      apiKey: apiKey,
      baseURL: 'https://api.deepseek.com',
    });
    this.model = model;
  }

  async generateCaption(prompt: string, systemPrompt: string): Promise<string> {
    return withRetry(async () => {
      const isReasoner = this.model === 'deepseek-reasoner';
      const messages: { role: 'system' | 'user'; content: string }[] = isReasoner 
        ? [{ role: 'user', content: `${systemPrompt}\n\n${prompt}` }]
        : [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: prompt },
          ];

      const params: Record<string, unknown> = {
        model: this.model,
        max_tokens: 4096,
        messages,
      };

      if (!isReasoner) {
        params.temperature = 0.8;
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const response = await this.client.chat.completions.create(params as any);

      const text = response.choices[0]?.message?.content;
      if (!text) {
        throw new Error('AIからテキスト応答が返されませんでした');
      }

      return text;
    });
  }

  async generateChat(messages: ChatMessage[], systemPrompt: string): Promise<string> {
    if (messages.length === 0) throw new Error('messages が空です');
    return withRetry(async () => {
      const isReasoner = this.model === 'deepseek-reasoner';
      // reasoner は system role 非対応のため先頭 user に結合
      const chatMessages: { role: 'system' | 'user' | 'assistant'; content: string }[] = isReasoner
        ? [
            { role: 'user' as const, content: `${systemPrompt}\n\n${messages[0]?.content ?? ''}` },
            ...messages.slice(1).map(m => ({ role: m.role, content: m.content })),
          ]
        : [
            { role: 'system' as const, content: systemPrompt },
            ...messages.map(m => ({ role: m.role, content: m.content })),
          ];

      const params: Record<string, unknown> = {
        model: this.model,
        max_tokens: 1024,
        messages: chatMessages,
      };
      if (!isReasoner) params.temperature = 0.7;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const response = await this.client.chat.completions.create(params as any);
      const text = response.choices[0]?.message?.content;
      if (!text) throw new Error('AIからテキスト応答が返されませんでした');
      return text;
    });
  }
}
