/**
 * OpenAI GPT プロバイダー実装
 */
import OpenAI from 'openai';
import type { AIProvider, ChatMessage } from './types';
import { withRetry } from './retry';

export class OpenAIProvider implements AIProvider {
  private client: OpenAI;
  private model: string;

  constructor(apiKey: string, model: string) {
    if (!apiKey) throw new Error('OpenAI APIキーが設定されていません');
    this.client = new OpenAI({ apiKey });
    this.model = model;
  }

  async generateCaption(prompt: string, systemPrompt: string): Promise<string> {
    return withRetry(async () => {
      const response = await this.client.chat.completions.create({
        model: this.model,
        max_tokens: 4096,
        temperature: 0.8,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: prompt },
        ],
      });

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
      const response = await this.client.chat.completions.create({
        model: this.model,
        max_tokens: 1024,
        temperature: 0.7,
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.map(m => ({ role: m.role, content: m.content })),
        ],
      });

      const text = response.choices[0]?.message?.content;
      if (!text) throw new Error('AIからテキスト応答が返されませんでした');
      return text;
    });
  }
}
