import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const devkit = join(root, 'node_modules', '.siwc-devkit');
const revision = '0a36fefeb913055c8c7a1a29b63d82b96b2e841a';
const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: 'inherit' });
const npm = (cwd, ...args) => run(process.execPath, [process.env.npm_execpath, ...args], cwd);

npm(root, 'ci');
run('git', ['clone', '--no-checkout', 'https://github.com/openai/sign-in-with-chatgpt-devkit.git', devkit], root);
run('git', ['checkout', '--detach', revision], devkit);
run('git', ['apply', join(root, 'siwc-transport.patch')], devkit);
npm(devkit, 'ci', '--ignore-scripts', '--workspace', '@siwc/local', '--include-workspace-root');
npm(devkit, 'run', 'build', '--workspace', '@siwc/local');
