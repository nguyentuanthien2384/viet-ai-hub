import axios from 'axios';
import { AI_DEMOS_URI, HOST } from '@/constant';

export function replaceObjectApiCall(data: { dataToPost: Record<string, unknown> }) {
    const { dataToPost } = data;
    return axios({
        method: 'post',
        url: `${HOST}${AI_DEMOS_URI}/replace-object`,
        data: dataToPost,
    });
}