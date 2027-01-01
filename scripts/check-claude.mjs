import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { claudeText, defaultClaudeModel, defaultGwaiModel } from '../backend/anthropic.js';

const gateway = process.argv[2] === 'gwai';
const provider = gateway ? 'gwai' : 'anthropic';
const keyName = gateway ? 'GWAI_API_KEY' : 'ANTHROPIC_API_KEY';
const label = gateway ? 'UniversalAI Claude Messages API' : 'Claude Messages API';

function selectedModel(service) {
    const file = service + '/.env';
    const config = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
    const model = gateway ? process.env.GWAI_MODEL || config.GWAI_MODEL || defaultGwaiModel
        : process.env.ANTHROPIC_MODEL || config.ANTHROPIC_MODEL || defaultClaudeModel;
    const workspace = gateway ? '' : process.env.ANTHROPIC_WORKSPACE_ID ?? config.ANTHROPIC_WORKSPACE_ID ?? '';
    return JSON.stringify({ model, workspace });
}

if (!process.env[keyName]?.trim()) {
    console.error('BLOCKED missing', keyName, 'Run npm run', gateway ? 'setup:gwai' : 'setup:claude');
    process.exitCode = 1;
} else {
    try {
        const models = new Set(['backend', 'rag-service'].map(selectedModel));
        for (const settings of models) {
            const answer = await claudeText([{ role: 'user', content: 'Return just the word OK.' }],
                { ...JSON.parse(settings), provider, maxTokens: 128 });
            if (!/\bOK\b/i.test(answer)) throw Error();
        }
        console.log('PASS', label);
    } catch (error) {
        console.error('BLOCKED', label, error.code || 'UNEXPECTED_RESPONSE', error.upstreamStatus || '');
        if (error.code === 'INVALID_KEY_FORMAT') console.error('Paste only the raw key, without quotes, variable name or Bearer.');
        if (error.code === 'GWAI_COST_LIMIT') console.error('The UniversalAI key has reached its spending limit. Check the gateway budget before retrying.');
        if (error.upstreamStatus === 401) console.error(gateway
            ? 'UniversalAI rejected GWAI_API_KEY. Verify the gateway account and rotate the key.'
            : 'Anthropic rejected ANTHROPIC_API_KEY. For UniversalAI keys use npm run setup:gwai instead.');
        process.exitCode = 1;
    }
}
