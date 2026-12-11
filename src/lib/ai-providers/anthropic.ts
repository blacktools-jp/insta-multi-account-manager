/**
 * Anthropic Claude プロバイダー実装
 */
import Anthropic from '@anthropic-ai/sdk';
import type { AIProvider, ChatMessage } from './types';
import { withRetry } from './retry';

export class AnthropicProvider implements AIProvider {
  private client: Anthropic;
  private model: string;

  constructor(apiKey: string, model: string) {
    if (!apiKey) throw new Error('Anthropic APIキーが設定されていません');
    this.client = new Anthropic({ apiKey });
    this.model = model;
  }

  async generateCaption(prompt: string, systemPrompt: string): Promise<string> {
    return withRetry(async () => {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: 4096,
        temperature: 0.8,
        system: systemPrompt,
        messages: [{ role: 'user', content: prompt }],
      });

      const textBlock = response.content.find(block => block.type === 'text');
      if (!textBlock || textBlock.type !== 'text') {
        throw new Error('AIからテキスト応答が返されませんでした');
      }
      return textBlock.text;
    });
  }

  async generateChat(messages: ChatMessage[], systemPrompt: string): Promise<string> {
    if (messages.length === 0) throw new Error('messages が空です');
    return withRetry(async () => {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: 1024,
        temperature: 0.7,
        system: systemPrompt,
        messages: messages.map(m => ({ role: m.role, content: m.content })),
      });

      const textBlock = response.content.find(block => block.type === 'text');
      if (!textBlock || textBlock.type !== 'text') {
        throw new Error('AIからテキスト応答が返されませんでした');
      }
      return textBlock.text;
    });
  }
}
