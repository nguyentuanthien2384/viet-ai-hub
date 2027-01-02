// These migrations are additive. createIndex checks existing definitions on every
// run, so a restored database can also repair a missing index. Never drop data.
export const migrations = [
    { version: '001', db: 'hub_catalog', indexes: [
        ['products', { sku: 1 }, { unique: true }],
        ['knowledge_teams', { kind: 1, name: 1 }, { unique: true }],
        ['knowledge_teams', { members: 1 }],
        ['knowledge_sources', { group: 1, enabled: 1 }],
        ['knowledge_sources', { updated: -1 }],
    ] },
    { version: '002', db: 'hub_state', indexes: [
        ...['backend_limits', 'backend_sessions', 'rag_limits'].map(name =>
            [name, { expiresAt: 1 }, { expireAfterSeconds: 0 }]),
    ] },
    { version: '003', db: 'hub_auth', indexes: [
        ['login_attempts', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
        ['conversations', { owner: 1, tool: 1, pinned: -1, updated: -1 }],
        ['conversations', { owner: 1, tool: 1, importId: 1 },
            { unique: true, partialFilterExpression: { importId: { $exists: true } } }],
        ['media.files', { 'metadata.expires': 1 }, { sparse: true }],
        ['media.files', { 'metadata.owner': 1, 'metadata.item': 1 }],
        ['usage', { month: 1, owner: 1 }],
        ['templates', { tool: 1, owner: 1, updated: -1 }],
        ['templates', { tool: 1, shared: 1, updated: -1 }],
    ] },
];

export function migrationScript(prefix = '') {
    if (prefix && !/^qa_[a-f0-9]{12}_$/.test(prefix)) throw Error('Invalid test prefix');
    const auth = prefix ? '' : "db.getSiblingDB('admin').auth('hub_admin', process.env.MONGO_INITDB_ROOT_PASSWORD);";
    return `${auth}
    for (const step of ${JSON.stringify(migrations)}) {
        const dest = db.getSiblingDB('${prefix}' + step.db);
        for (const [name, keys, options] of step.indexes) {
            dest.getCollection(name).createIndex(keys, options || {});
        }
        dest.schema_migrations.updateOne({_id: step.version},
            {$setOnInsert: {appliedAt: new Date()}}, {upsert: true});
        print('Verified migration ' + step.version);
    }`;
}

export const migrateCommand = ['exec', '-T', 'mongo', 'mongosh', '--quiet', '--eval', migrationScript()];
