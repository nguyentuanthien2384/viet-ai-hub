import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import RichText from '@/components/RichText';
import * as formatting from '@/components/helper/richtext.helper';

vi.mock('@/components/icon/Icon', () => ({ default: () => <svg aria-hidden='true' /> }));
afterEach(cleanup);

it('handles formatting shortcuts without intercepting ordinary typing', () => {
	const toggle = vi.spyOn(formatting, 'toggleMark');
	render(<RichText value={[]} handleChange={vi.fn()} />);
	const editor = screen.getByRole('textbox');
	// Slate checks this browser property, which jsdom does not implement.
	Object.defineProperty(editor, 'isContentEditable', { value: true });
	const key = { key: 'b', keyCode: 66, which: 66 };

	expect(fireEvent.keyDown(editor, key)).toBe(true);
	expect(toggle).not.toHaveBeenCalled();
	expect(fireEvent.keyDown(editor, { ...key, ctrlKey: true })).toBe(false);
	expect(toggle).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'bold');
});
