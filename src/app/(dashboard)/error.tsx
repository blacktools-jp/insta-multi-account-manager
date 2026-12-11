'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[400px] p-8">
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 max-w-md text-center">
        <h2 className="text-lg font-semibold text-red-800 mb-2">エラーが発生しました</h2>
        <p className="text-red-600 text-sm mb-4">{error.message || '予期しないエラーが発生しました'}</p>
        <button
          onClick={reset}
          className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm"
        >
          再試行
        </button>
      </div>
    </div>
  );
}
