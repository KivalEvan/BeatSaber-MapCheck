import { parse } from '@babel/parser';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, extname, join, posix } from 'node:path';

const codeExtension = /\.[cm]?[jt]sx?$/;
const camelFile = /^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9-]*)*$/;
const componentFile = /^[A-Z][a-zA-Z0-9]*$/;
const paths = ['src', 'tests', 'scripts'].flatMap((dir) =>
   readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).split(/[\\/]/).join('/')),
);
paths.push('vite.config.js');

const modules = new Set(paths.filter((path) => codeExtension.test(path)));
const sourceDirectories = new Set(paths.filter((path) => path.startsWith('src/')).map(dirname));
const graph = new Map();
const errors = [];

function runtimeSource(node) {
   if (node.type === 'ImportDeclaration') {
      if (
         node.importKind === 'type' ||
         (node.specifiers.length &&
            node.specifiers.every(({ importKind }) => importKind === 'type'))
      ) {
         return;
      }
   } else if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') {
      if (node.exportKind === 'type') return;
      if (
         node.specifiers?.length &&
         node.specifiers.every(({ exportKind }) => exportKind === 'type')
      )
         return;
   } else {
      return;
   }
   return node.source?.value;
}

function resolveLocal(path, specifier) {
   const target = posix.join(dirname(path), specifier);
   return [
      target,
      ...['ts', 'tsx', 'mts', 'js', 'mjs'].flatMap((extension) => [
         `${target}.${extension}`,
         `${target}/index.${extension}`,
      ]),
   ].find((candidate) => modules.has(candidate));
}

for (const path of paths.sort()) {
   if (path.startsWith('tests/resources/')) continue;
   const extension = extname(path);
   const stem = basename(path, extension);
   if (path !== 'src/vite-env.d.ts' && (codeExtension.test(path) || extension === '.scss')) {
      const name = (extension === '.scss' ? stem.replace(/^_/, '') : stem).replace(/\.module$/, '');
      if (
         !camelFile.test(name) &&
         !((extension === '.tsx' || stem.endsWith('.module')) && componentFile.test(name))
      ) {
         errors.push(`${path}: use camel case for source names and Pascal case for components.`);
      }
   }
   if (!modules.has(path) || path.endsWith('.d.ts')) continue;
   if (
      /^tests\/.+\/[^/]+\.test\.[jt]sx?$/.test(path) &&
      !sourceDirectories.has(dirname(path).replace(/^tests\//, 'src/'))
   ) {
      errors.push(`${path}: place tests in the directory that mirrors their source.`);
   }

   const imports = [];
   const code = readFileSync(path, 'utf8');
   const { program } = parse(code, {
      sourceType: 'module',
      plugins: [
         extension.endsWith('x') ? 'jsx' : null,
         /\.[cm]?tsx?$/.test(path) ? 'typescript' : null,
      ].filter(Boolean),
   });
   for (const node of program.body) {
      const declaration = node.type.startsWith('Export') ? node.declaration : node;
      const functions =
         declaration?.type === 'VariableDeclaration'
            ? declaration.declarations.map(({ init }) => init)
            : [declaration];
      for (const fn of functions) {
         if (fn?.type === 'ArrowFunctionExpression' || fn?.type === 'FunctionExpression') {
            errors.push(
               `${path}:${fn.loc.start.line}: use a declaration for a top-level function.`,
            );
         }
      }

      const specifier = runtimeSource(node);
      if (!specifier?.startsWith('.')) continue;
      const moduleStyle = `${stem}.module.scss`;
      if (
         extension === '.tsx' &&
         basename(specifier) === moduleStyle &&
         specifier !== `./${moduleStyle}`
      ) {
         errors.push(`${path}:${node.loc.start.line}: keep ${moduleStyle} beside its component.`);
      }
      const target = resolveLocal(path, specifier);
      if (target) imports.push(target);
   }
   graph.set(path, imports);
}

const checked = new Set();
const visiting = new Set();

function checkCycles(path) {
   if (visiting.has(path)) {
      const cycle = [...visiting];
      errors.push(`Circular import: ${[...cycle.slice(cycle.indexOf(path)), path].join(' -> ')}`);
      return;
   }
   if (checked.has(path)) return;
   visiting.add(path);
   for (const dependency of graph.get(path) ?? []) checkCycles(dependency);
   visiting.delete(path);
   checked.add(path);
}

for (const path of graph.keys()) checkCycles(path);
for (const error of errors) console.error(error);
if (errors.length) process.exitCode = 1;
