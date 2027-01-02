import axios from 'axios';
import { AI_DEMOS_URI, HOST } from '@/constant';
import type { operations } from '@/types/ai-demos/api.generated';

export type Input<K extends keyof operations> =
	operations[K]['requestBody']['content']['application/json'];
export type Output<K extends keyof operations> =
	operations[K]['responses'][200]['content']['application/json'];

export function endpoint<K extends keyof operations>(path: K) {
	return ({ dataToPost, signal }: { dataToPost: Input<K>; signal?: AbortSignal }) =>
		axios.post<Output<K>>(`${HOST}${AI_DEMOS_URI}/${path}`, dataToPost, { signal });
}
