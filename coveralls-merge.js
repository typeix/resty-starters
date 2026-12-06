/**
 * Concatenate every package's coverage report into one `./lcov.info`.
 *
 * Each workspace package writes its own `coverage/lcov.info` and Coveralls expects
 * a single file, so this reads the package list from `lerna.json` rather than a
 * hardcoded array — adding a package is picked up automatically.
 *
 * The work happens in `exports.module = Promise.all(...)`: the assignment is
 * evaluated eagerly, so running the file is enough. Nothing imports the export —
 * `.travis.yml` and the `coveralls-merge` npm script both invoke it as
 * `node coveralls-merge.js`, which is why the name is vestigial but harmless.
 *
 * Paths are relative to the working directory, so it must run from the repo root
 * after the per-package test tasks have produced their lcov files.
 */
const fs = require("fs");
// create reports
const packages = JSON.parse(fs.readFileSync("./lerna.json", {encoding: "utf8"}))
  .packages
  .map(name =>  name + "/coverage/lcov.info");

exports.module = Promise.all(
  packages.map(file => {
    console.log("file", file);
    return new Promise((resolve, reject) => {
      fs.readFile(file, (err, data) => {
        if (err) {
          reject(err);
        } else {
          resolve(data);
        }
      })
    })
  })
)
  .then(data =>
    new Promise(
      resolve =>
        fs.writeFile("./lcov.info", Buffer.concat(data), resolve))
  )
  .catch(error => console.error(error));
