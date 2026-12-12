import { useState } from 'react';
import { Button } from './ui';

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the text is still visible and selectable next to the button.
    }
  }

  return (
    <Button variant="secondary" onClick={() => void copy()} aria-live="polite">
      {copied ? 'Copied!' : label}
    </Button>
  );
}
