import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import Alert from '@/app/[locale]/ai/_common/AiErrorAlert.common';
import useAiRequest from '@/hooks/useAiRequest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'en' } }) }));
vi.mock('@/components/icon/Icon', () => ({ default: () => <svg aria-hidden='true' /> }));
afterEach(cleanup);

it('announces failures, labels the dismiss button and passes axe checks', async () => {
	const dismiss = vi.fn();
	const { container } = render(<Alert service='rag' onDismiss={dismiss} />);
	expect(screen.getByRole('alert')).toHaveTextContent('Check your connection');
	const button = screen.getByRole('button', { name: 'Dismiss' });
	fireEvent.click(button);
	expect(dismiss).toHaveBeenCalledOnce();
	const report = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
	expect(report.violations).toEqual([]);
});

it('ignores duplicate submits and late responses after cancellation', async () => {
	const { result } = renderHook(useAiRequest);
	let finish!: (value: string) => void;
	const delayed = new Promise<string>((resolve) => {
		finish = resolve;
	});
	const task = vi.fn((_signal: AbortSignal) => delayed);
	const accept = vi.fn();
	act(() => {
		void result.current.run(task, accept);
		void result.current.run(task, accept);
	});
	expect(task).toHaveBeenCalledOnce();
	expect(result.current.pending).toBe(true);
	act(() => result.current.cancel());
	expect(task.mock.calls[0][0].aborted).toBe(true);
	await act(async () => {
		finish('old');
		await result.current.run(async () => 'new', accept);
	});
	expect(accept.mock.calls).toEqual([['new']]);
	expect(result.current.pending).toBe(false);
});

it('shows a localized error and aborts pending work on unmount', async () => {
	const { result, unmount } = renderHook(useAiRequest);
	await act(() =>
		result.current.run(async () => {
			throw new Error('private');
		}, vi.fn()),
	);
	expect(result.current.error).toBe('Request failed. Please try again.');
	const task = vi.fn((_signal: AbortSignal) => new Promise(() => {}));
	act(() => {
		void result.current.run(task, vi.fn());
	});
	expect(result.current.error).toBe('');
	unmount();
	expect(task.mock.calls[0][0].aborted).toBe(true);
});
