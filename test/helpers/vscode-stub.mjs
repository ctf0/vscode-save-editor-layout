// Minimal in-memory stub of the vscode API surface used by src/ modules.
// Wired in via loader.mjs so tests run without the real `vscode` module,
// which only exists inside the extension host.

const fixture = {
    list : [
        {file: 'state_snapshot_1.vscdb', name: 'First'},
        {file: 'state_snapshot_2.vscdb', name: 'Second'},
    ],
}

const settings = {...fixture}
const registeredCommands = new Map()
const errorMessages = []
const infoMessages = []
const warningMessages = []
const quickPickCalls = []
let warningResponse = 'Yes'
let quickPickHandler = () => undefined

function getConfiguration() {
    return {
        get(key, fallback) {
            return key in settings ? settings[key] : fallback
        },
        async update(key, value) {
            settings[key] = value
        },
        inspect(key) {
            return {
                key,
                defaultValue         : undefined,
                globalValue          : undefined,
                workspaceValue       : settings[key],
                workspaceFolderValue : undefined,
            }
        },
    }
}

export const workspace = {getConfiguration}
export const ConfigurationTarget = {Global: 1, Workspace: 2, WorkspaceFolder: 3}
export const commands = {
    async executeCommand() {
        return undefined
    },
    registerCommand(command, callback) {
        registeredCommands.set(command, callback)

        return {
            dispose() {
                registeredCommands.delete(command)
            },
        }
    },
}
export const window = {
    async showErrorMessage(message) {
        errorMessages.push(message)

        return message
    },
    async showInformationMessage(message) {
        infoMessages.push(message)

        return message
    },
    async showWarningMessage(message) {
        warningMessages.push(message)

        return warningResponse
    },
    async showQuickPick(items, options) {
        quickPickCalls.push({items, options})

        return quickPickHandler(items, options)
    },
}

export const __test = {
    get settings() {
        return settings
    },
    get registeredCommands() {
        return registeredCommands
    },
    get errorMessages() {
        return errorMessages
    },
    get infoMessages() {
        return infoMessages
    },
    get warningMessages() {
        return warningMessages
    },
    get quickPickCalls() {
        return quickPickCalls
    },
    setWarningResponse(value) {
        warningResponse = value
    },
    setQuickPickHandler(fn) {
        quickPickHandler = fn
    },
    reset() {
        for (const key of Object.keys(settings)) {
            delete settings[key]
        }

        Object.assign(settings, fixture)
        registeredCommands.clear()
        errorMessages.length = 0
        infoMessages.length = 0
        warningMessages.length = 0
        quickPickCalls.length = 0
        warningResponse = 'Yes'
        quickPickHandler = () => undefined
    },
}
