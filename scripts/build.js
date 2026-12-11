const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const pub = path.join(root, "public");

function copyFile(srcRel, destRel) {
  const src = path.join(root, srcRel);
  const dest = path.join(pub, destRel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log(`Copied ${srcRel} -> public/${destRel}`);
}

// Scramjet core
copyFile("node_modules/@mercuryworkshop/scramjet/dist/scramjet.js", "scramjet/scramjet.js");
copyFile("node_modules/@mercuryworkshop/scramjet/dist/scramjet.wasm", "scramjet/scramjet.wasm");

// Scramjet controller
copyFile("node_modules/@mercuryworkshop/scramjet-controller/dist/controller.api.js", "controller/controller.api.js");
copyFile("node_modules/@mercuryworkshop/scramjet-controller/dist/controller.inject.js", "controller/controller.inject.js");
copyFile("node_modules/@mercuryworkshop/scramjet-controller/dist/controller.sw.js", "controller/controller.sw.js");

// Transports (saved as .js so static hosts like Surge.sh always serve application/javascript)
copyFile("node_modules/@mercuryworkshop/epoxy-transport/dist/index.mjs", "epoxy/index.js");
copyFile("node_modules/@mercuryworkshop/libcurl-transport/dist/index.mjs", "libcurl/index.js");

console.log("Build complete!");
