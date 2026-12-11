/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import GeneratePage from '../page';
import { ToastProvider } from '@/components/ui/Toast';
import { ConfirmProvider } from '@/components/ui/ConfirmDialog';

// fetchのモック作成
global.fetch = jest.fn();

/** テスト用ラッパー（Toast/ConfirmProvider を含む） */
function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <ConfirmProvider>{children}</ConfirmProvider>
    </ToastProvider>
  );
}

describe('GeneratePage Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('アカウント一覧をフェッチしてセレクトボックスに表示すること', async () => {
    // APIのモック応答を定義
    const mockAccounts = [
      { instagram_id: '12345', username: 'test_user_1', display_name: 'Test Account 1' },
      { instagram_id: '67890', username: 'test_user_2', display_name: '' },
    ];

    (global.fetch as jest.Mock).mockResolvedValue({
      json: jest.fn().mockResolvedValue({ success: true, data: mockAccounts }),
    });

    render(<GeneratePage />, { wrapper: Wrapper });

    // 初期状態では「アカウントが見つかりません」などが表示されるか、フェッチが走る
    expect(global.fetch).toHaveBeenCalledWith('/insta-manager/api/accounts');

    // モックデータがセレクトボックスのオプションとしてロードされるのを待つ
    await waitFor(() => {
      // test_user_1 がオプションとして存在することを確認
      const options = screen.getAllByRole('option');
      const hasTestUser = options.some(opt => opt.textContent?.includes('test_user_1 - Test Account 1'));
      expect(hasTestUser).toBe(true);
    });

    // test_user_2 も正しく表示されること (display_nameがない場合のフォールバック挙動)
    const options = screen.getAllByRole('option');
    const hasTestUser2 = options.some(opt => opt.textContent?.includes('test_user_2') && !opt.textContent?.includes('-'));
    expect(hasTestUser2).toBe(true);
  });

  it('フェッチがエラーになった場合はフェイルセーフとして空を表示すること', async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new Error('Network error'));

    render(<GeneratePage />, { wrapper: Wrapper });

    await waitFor(() => {
      expect(screen.getByText('アカウントが見つかりません')).toBeInTheDocument();
    });
  });
});
