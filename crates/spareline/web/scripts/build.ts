// Bundles the UI into dist/: index.html plus content-hashed assets under
// /assets/, which the server caches forever, each with the Brotli and gzip
// copies it can send.
import {
	copyFileSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import type { BunPlugin } from "bun";
import tailwind from "bun-plugin-tailwind";

const root = join(import.meta.dir, "..");
const outdir = join(root, "dist");
const assets = join(outdir, "assets");

// Tailwind looks for class names in the files under the working directory,
// so a build started elsewhere, such as the repository root, would pick up
// words from the Rust sources.
process.chdir(root);

const hashOf = (content: string | Uint8Array) => Bun.hash(content).toString(36);

async function bundle(options: Parameters<typeof Bun.build>[0]) {
	const result = await Bun.build({ outdir, minify: true, ...options });
	if (!result.success)
		throw new AggregateError(result.logs, "the web UI did not build");
	return result.outputs;
}

// Pergola's stylesheet with only the parts the UI uses, and its fonts as
// files, which Bun would otherwise write into the stylesheet.
function pergola(temp: string): BunPlugin {
	return {
		name: "pergola",
		setup(build) {
			const styles = join(temp, "pergola.css");
			const cli = join(root, "node_modules/pergola/css-cli.ts");
			const trimmed = Bun.spawnSync(
				["bun", cli, join(root, "src"), "--out", styles],
				{ stderr: "inherit" },
			);
			if (trimmed.exitCode !== 0) throw new Error("pergola-css failed");
			build.onResolve({ filter: /^pergola\/styles\.css$/ }, () => ({
				path: styles,
			}));
			build.onResolve({ filter: /\.woff2$/ }, ({ path, importer }) => {
				const file = resolve(importer, "..", path);
				// Pergola gives a changed font another name.
				const name = basename(path);
				copyFileSync(file, join(assets, name));
				return { path: `/assets/${name}`, external: true };
			});
		},
	};
}

// Writes the stylesheet and returns its address. It is built apart from the
// page, with Bun as its target: for a browser, Bun rewrites light-dark() and
// repeats each :is() rule for browsers Pergola does not support.
async function buildStyles(temp: string): Promise<string> {
	const [sheet] = await bundle({
		entrypoints: [join(root, "src/app.css")],
		outdir: temp,
		target: "bun",
		plugins: [tailwind, pergola(temp)],
	});
	if (!sheet) throw new Error("the stylesheet did not build");
	const css = readFileSync(sheet.path, "utf8");
	const name = `app-${hashOf(css)}.css`;
	writeFileSync(join(assets, name), css);
	return `/assets/${name}`;
}

// Has the browser fetch what the first script imports along with it, not
// once it has read that script.
function preloads(html: string): string {
	const entry = /<script type="module"[^>]* src="\/([^"]+)"/.exec(html)?.[1];
	if (!entry) throw new Error("index.html has no script");
	const code = readFileSync(join(outdir, entry), "utf8");
	return new Bun.Transpiler({ loader: "js" })
		.scanImports(code)
		.filter(({ kind }) => kind === "import-statement")
		.map(({ path }) => `<link rel="modulepreload" crossorigin href="${path}">`)
		.join("");
}

const temp = mkdtempSync(join(tmpdir(), "spareline-web-"));
try {
	rmSync(outdir, { recursive: true, force: true });
	await bundle({
		entrypoints: [join(root, "index.html")],
		target: "browser",
		sourcemap: "linked",
		splitting: true,
		naming: {
			entry: "[name].[ext]",
			chunk: "assets/[name]-[hash].[ext]",
			asset: "assets/[name]-[hash].[ext]",
		},
		publicPath: "/",
		external: ["*.css"],
		// Without it React ships its development build.
		define: { "process.env.NODE_ENV": JSON.stringify("production") },
	});
	const page = join(outdir, "index.html");
	const styles = await buildStyles(temp);
	const built = readFileSync(page, "utf8");
	const html = built
		.replace("./src/app.css", styles)
		.replace("</head>", `${preloads(built)}</head>`);
	if (!html.includes(`href="${styles}"`))
		throw new Error("index.html does not link the stylesheet");
	writeFileSync(page, html);
} finally {
	rmSync(temp, { recursive: true, force: true });
}

for (const name of readdirSync(assets)) {
	const file = join(assets, name);
	const content = readFileSync(file);
	console.log(`${name.padEnd(48)} ${(content.length / 1024).toFixed(1)} KiB`);
	// Fonts and pictures are packed already.
	if (!/\.(?:js|css|svg)$/.test(name)) continue;
	writeFileSync(`${file}.br`, brotliCompressSync(content));
	writeFileSync(`${file}.gz`, gzipSync(content, { level: 9 }));
}
