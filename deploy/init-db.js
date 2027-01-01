// The application never receives the administrative credential.
const catalog = db.getSiblingDB('hub_catalog');
catalog.createUser({
    user: 'hub',
    pwd: process.env.MONGO_APP_PASSWORD,
    roles: [
        { role: 'readWrite', db: 'hub_catalog' },
        { role: 'readWrite', db: 'hub_state' },
    ],
});
catalog.products.createIndex({ sku: 1 }, { unique: true });
