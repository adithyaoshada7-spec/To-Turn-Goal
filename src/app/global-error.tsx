"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-zinc-50 p-6 text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100">
        <div className="max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-[#111113]">
          <h1 className="text-lg font-semibold">Unexpected Application Error</h1>
          <p className="mt-2 text-xs text-zinc-500">
            Reload the application to recover cleanly.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            Reload App
          </button>
        </div>
      </body>
    </html>
  );
}
