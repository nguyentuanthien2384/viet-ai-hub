import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { migrations, migrationScript } from './migrations.mjs';

const prefix = 'qa_' + randomBytes(6).toString('hex') + '_';
const script = migrationScript(prefix);
const verify = `const steps = ${JSON.stringify(migrations)};
const names = steps.map(s => '${prefix}' + s.db);
if (db.getMongo().getDBNames().some(n => names.includes(n))) throw Error('Test database exists');
try {
    ${script}
    ${script}
    for (const step of steps) {
        const dest = db.getSiblingDB('${prefix}' + step.db);
        if (dest.schema_migrations.countDocuments({}) !== 1) throw Error('Unexpected migration count');
        for (const [name, keys] of step.indexes)
            if (!dest.getCollection(name).getIndexes().some(i => JSON.stringify(i.key) === JSON.stringify(keys)))
                throw Error('Index missing on ' + name);
    }
    print('PASS migrations, repeated execution and index management');
} finally {
    for (const name of names) db.getSiblingDB(name).dropDatabase();
}`;
execFileSync('mongosh', ['mongodb://127.0.0.1:27017', '--quiet', '--norc', '--eval', verify],
    { stdio: 'inherit', windowsHide: true, timeout: 60000 });
