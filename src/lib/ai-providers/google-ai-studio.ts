/**
 * Google AI Studio プロバイダー実装
 * @google/generative-ai SDK使用（APIキー認証）
 */
import { GoogleGenerativeAI } from '@google/generative-ai';
import type { AIProvider, ChatMessage } from './types';
import { withRetry } from './retry';

export class GoogleAIStudioProvider implements AIProvider {
  private genAI: GoogleGenerativeAI;
  private model: string;

  constructor(apiKey: string, model: string) {
    if (!apiKey) throw new Error('Google AI Studio APIキーが設定されていません');
    this.genAI = new GoogleGenerativeAI(apiKey);
    this.model = model;
  }

  async generateCaption(prompt: string, systemPrompt: string): Promise<string> {
    const model = this.genAI.getGenerativeModel({
      model: this.model,
      systemInstruction: systemPrompt,
    });

    return withRetry(async () => {
      const result = await model.generateContent(prompt);
      const response = result.response;
      const text = response.text();

      if (!text) {
        throw new Error('AIからテキスト応答が返されませんでした');
      }

      return text;
    });
  }

  async generateChat(messages: ChatMessage[], systemPrompt: string): Promise<string> {
    if (messages.length === 0) throw new Error('messages が空です');
    const model = this.genAI.getGenerativeModel({
      model: this.model,
      systemInstruction: systemPrompt,
    });

    // Gemini は role: 'user' | 'model' を使う
    const history = messages.slice(0, -1).map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
    const lastMessage = messages[messages.length - 1];

    return withRetry(async () => {
      const chat = model.startChat({ history });
      const result = await chat.sendMessage(lastMessage.content);
      const text = result.response.text();
      if (!text) throw new Error('AIからテキスト応答が返されませんでした');
      return text;
    });
  }
}
