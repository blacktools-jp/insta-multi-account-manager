/**
 * Google Vertex AI プロバイダー実装
 * @google-cloud/vertexai SDK使用（GCPサービスアカウント認証）
 */
import { VertexAI } from '@google-cloud/vertexai';
import type { AIProvider, VertexCredentials, ChatMessage } from './types';
import { withRetry } from './retry';

export class GoogleVertexProvider implements AIProvider {
  private vertexAI: VertexAI;
  private model: string;

  constructor(credentials: VertexCredentials, model: string) {
    if (!credentials.projectId) throw new Error('Google Vertex AI プロジェクトIDが設定されていません');

    // サービスアカウントJSON認証情報をパース
    let googleAuthOptions: Record<string, unknown> | undefined;
    if (credentials.credentials) {
      try {
        const parsed = JSON.parse(credentials.credentials);
        googleAuthOptions = { credentials: parsed };
      } catch {
        throw new Error('サービスアカウントJSON認証情報のパースに失敗しました');
      }
    }

    this.vertexAI = new VertexAI({
      project: credentials.projectId,
      location: credentials.location || 'us-central1',
      googleAuthOptions,
    });
    this.model = model;
  }

  async generateCaption(prompt: string, systemPrompt: string): Promise<string> {
    const generativeModel = this.vertexAI.getGenerativeModel({
      model: this.model,
      systemInstruction: { role: 'system', parts: [{ text: systemPrompt }] },
    });

    return withRetry(async () => {
      const result = await generativeModel.generateContent({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens: 4096,
          temperature: 0.8,
        },
      });

      const text = result.response?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        throw new Error('AIからテキスト応答が返されませんでした');
      }

      return text;
    });
  }

  async generateChat(messages: ChatMessage[], systemPrompt: string): Promise<string> {
    if (messages.length === 0) throw new Error('messages が空です');
    const generativeModel = this.vertexAI.getGenerativeModel({
      model: this.model,
      systemInstruction: { role: 'system', parts: [{ text: systemPrompt }] },
    });

    const contents = messages.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    return withRetry(async () => {
      const result = await generativeModel.generateContent({
        contents,
        generationConfig: {
          maxOutputTokens: 1024,
          temperature: 0.7,
        },
      });
      const text = result.response?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('AIからテキスト応答が返されませんでした');
      return text;
    });
  }
}
