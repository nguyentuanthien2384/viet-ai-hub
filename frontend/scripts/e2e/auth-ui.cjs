const { browse, baseURL } = require('./browser.cjs');
const assert = require('node:assert/strict');
const name = process.env.TEST_USER,
	pass = process.env.TEST_PASSWORD;
delete process.env.TEST_USER;
browse(async (p) => {
	const button = (name) => p.getByRole('button', { name, exact: true }).first();
	await p.goto('/ai/chat/chat-bot');
	await p.getByText('Vui lòng đăng nhập để sử dụng công cụ này.').waitFor();
	assert.equal(await p.locator('main input').count(), 0);
	console.log('PASS anonymous');
	await p.locator('main').getByRole('link', { name: 'Đăng nhập' }).first().click();
	await p.locator('[name=username]').fill(name);
	await p.locator('[name=password]').fill('wrong-test-password');
	await button('Đăng nhập').click();
	await p.getByRole('alert').filter({ hasText: 'Không thể đăng nhập' }).first().waitFor();
	console.log('PASS invalid login');
	await p.locator('[name=password]').fill(pass);
	await button('Đăng nhập').click();
	await p.waitForURL(baseURL + '/ai/chat/chat-bot');
	await button('Cuộc trò chuyện mới').waitFor();
	console.log('PASS login and return');
	await p.goto('/account');
	await p.getByText('Bảo mật tài khoản', { exact: true }).first().waitFor();
	await p.getByText('credentials:' + name, { exact: false }).first().waitFor();
	assert.equal(await p.getByText('Quản lý người dùng').count(), 0);
	console.log('PASS local account page and role');
	await p.goto('/en/ai/chat/chat-bot');
	await button('New conversation').waitFor();
	await p.getByPlaceholder('Ask a question...').waitFor();
	await button('Send').waitFor();
	await p.getByText('Suggestions', { exact: true }).first().waitFor();
	console.log('PASS EN chat');
	await p.goto('/ai/dashboard');
	assert.equal(p.url(), baseURL + '/en/ai/dashboard');
	await p.goto('/');
	assert.equal(p.url(), baseURL + '/en');
	await button('Sign out').waitFor();
	console.log('PASS same-origin locale redirects');
	// We are already on /en. Wait for the session change before navigating away.
	const [logout] = await Promise.all([
		p.waitForResponse(
			(r) => r.url().endsWith('/api/auth/signout') && r.request().method() === 'POST',
		),
		button('Sign out').click(),
	]);
	assert.equal(logout.status(), 200);
	await p.getByRole('link', { name: 'Sign in', exact: true }).first().waitFor();
	assert.equal(p.url(), baseURL + '/en');
	await p.goto('/en/ai/chat/chat-bot');
	await p.getByText('Sign in to use this tool.').waitFor();
	assert.equal(await p.locator('main input').count(), 0);
	console.log('PASS logout and anonymous EN');
}).catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
