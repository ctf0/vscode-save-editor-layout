// Aliases the bare `vscode` specifier (which does not exist in node_modules)
// to the local stub, and resolves extensionless relative TypeScript imports,
// so unit tests can import src/ modules outside the extension host.
// Run with: node --test --import ./test/helpers/loader.mjs

import * as moduleApi from 'node:module'
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'

const stubUrl = pathToFileURL(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'vscode-stub.mjs'),
).href

function resolveSpecifier(specifier, context, nextResolve) {
    if (specifier === 'vscode') {
        return nextResolve(stubUrl, context)
    }

    if (specifier.startsWith('.') && !path.extname(specifier) && context.parentURL?.endsWith('.ts')) {
        return nextResolve(`${specifier}.ts`, context)
    }

    return nextResolve(specifier, context)
}

if (typeof moduleApi.registerHooks === 'function') {
    moduleApi.registerHooks({
        resolve: resolveSpecifier,
    })
} else {
    const hookSource = `
        import path from 'node:path'
        const stubUrl = ${JSON.stringify(stubUrl)}
        export async function resolve(specifier, context, nextResolve) {
            if (specifier === 'vscode') {
                return nextResolve(stubUrl, context)
            }
            if (specifier.startsWith('.') && !path.extname(specifier) && context.parentURL?.endsWith('.ts')) {
                return nextResolve(specifier + '.ts', context)
            }
            return nextResolve(specifier, context)
        }
    `
    moduleApi.register(`data:text/javascript,${encodeURIComponent(hookSource)}`)
}
