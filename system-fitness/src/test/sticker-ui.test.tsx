import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { StickerDraft, MessageBody } from '../components/Stickers';

it('shows a removable sticker preview and leaves sending to the composer', () => {
  const clear = vi.fn();
  const send = vi.fn();
  const {rerender} = render(<form onSubmit={send}>
    <StickerDraft text=":em-grind:" clear={clear} disabled={false}><input /></StickerDraft>
  </form>);
  expect(screen.getByRole('status')).toHaveTextContent('In the Grind');
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(screen.getByRole('button', {name:'Remove sticker'}));
  expect(clear).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
  rerender(<MessageBody text=":em-grind:"/>);
  expect(screen.getByRole('img', {name:'In the Grind'})).toBeInTheDocument();
  rerender(<MessageBody text="See :em-grind:"/>);
  expect(screen.getByText('See :em-grind:')).toBeInTheDocument();
});
