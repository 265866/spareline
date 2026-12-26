// Bundles the UI into dist/: index.html plus content-hashed assets under
// /assets/, which the server caches forever, each with the Brotli and gzip
// copies it can send.
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import tailwind from "bun-plugin-tailwind";

const root = join(import.meta.dir, "..");
const outdir = join(root, "dist");

// Tailwind looks for class names in the files under the working directory,
// so a build started elsewhere, such as the repository root, would pick up
// words from the Rust sources.
process.chdir(root);
rmSync(outdir, { recursive: true, force: true });
const result = await Bun.build({
	entrypoints: [join(root, "index.html")],
	outdir,
	target: "browser",
	plugins: [tailwind],
	minify: true,
	sourcemap: "linked",
	naming: {
		entry: "[name].[ext]",
		chunk: "assets/[name]-[hash].[ext]",
		asset: "assets/[name]-[hash].[ext]",
	},
	publicPath: "/",
	// Without it React ships its development build.
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
});
if (!result.success)
	throw new AggregateError(result.logs, "the web UI did not build");
const assets = join(outdir, "assets");
for (const name of readdirSync(assets)) {
	// Fonts and pictures are packed already.
	if (!/\.(?:js|css|svg)$/.test(name)) continue;
	const file = join(assets, name);
	const content = readFileSync(file);
	writeFileSync(`${file}.br`, brotliCompressSync(content));
	writeFileSync(`${file}.gz`, gzipSync(content, { level: 9 }));
}
for (const output of result.outputs)
	console.log(
		`${output.path.slice(outdir.length + 1).padEnd(40)} ${(output.size / 1024).toFixed(1)} KiB`,
	);
