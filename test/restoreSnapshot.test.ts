import {test, beforeEach} from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

// vscode is aliased to test/helpers/vscode-stub.mjs via test/helpers/loader.mjs
const vscodeStub = await import('./helpers/vscode-stub.mjs')
const util = await import('../src/libs/util.ts')
const {WorkspaceStorageReader} = await import('../src/libs/workspaceStorageReader.ts')
const {registerCommands} = await import('../src/libs/commands.ts')

function createWorkspaceFixture(snapshotFiles: string[]) {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sel-restore-test-'))
    const extStorageDir = path.join(rootDir, 'ctf0.save-editors-layout')

    fs.mkdirSync(extStorageDir, {recursive: true})
    fs.writeFileSync(path.join(rootDir, 'state.vscdb'), 'db')

    for (const file of snapshotFiles) {
        fs.writeFileSync(path.join(rootDir, file), 'snapshot')
    }

    const context = {
        storageUri       : {fsPath: extStorageDir},
        globalStorageUri : {fsPath: path.join(rootDir, 'global')},
    } as any

    const relaunchCalls: Array<{op: any, marker: any}> = []
    const reader = new WorkspaceStorageReader(context, async(op, marker) => {
        relaunchCalls.push({op, marker})
    })
    const treeProvider = {refresh() {}} as any
    registerCommands(context, reader, treeProvider)

    const restoreCommand = vscodeStub.__test.registeredCommands.get('editorLayout.restoreSnapshot')
    assert.ok(restoreCommand, 'editorLayout.restoreSnapshot command should be registered')

    return {
        rootDir,
        reader,
        restoreCommand,
        relaunchCalls,
        cleanup() {
            fs.rmSync(rootDir, {recursive: true, force: true})
        },
    }
}

beforeEach(() => {
    vscodeStub.__test.reset()
    util.readConfig()
})

test('restoreSnapshot with tree view file name restores directly without QuickPick', async() => {
    const fixture = createWorkspaceFixture(['state_snapshot_1.vscdb'])

    try {
        await fixture.restoreCommand('state_snapshot_1.vscdb')

        assert.equal(vscodeStub.__test.quickPickCalls.length, 0)
        assert.equal(vscodeStub.__test.errorMessages.length, 0)
        assert.equal(fixture.relaunchCalls.length, 1)
        assert.deepEqual(fixture.relaunchCalls[0], {
            op : {
                type   : 'copy',
                source : path.join(fixture.rootDir, 'state_snapshot_1.vscdb'),
                dest   : path.join(fixture.rootDir, 'state.vscdb'),
            },
            marker : {
                type : 'snapshot',
                name : 'First',
            },
        })
    } finally {
        fixture.cleanup()
    }
})

test('restoreSnapshot with tree item object restores directly without QuickPick', async() => {
    const fixture = createWorkspaceFixture(['state_snapshot_2.vscdb'])

    try {
        await fixture.restoreCommand({label: 'Second', filePath: 'state_snapshot_2.vscdb'})

        assert.equal(vscodeStub.__test.quickPickCalls.length, 0)
        assert.equal(vscodeStub.__test.errorMessages.length, 0)
        assert.equal(fixture.relaunchCalls.length, 1)
        assert.deepEqual(fixture.relaunchCalls[0].marker, {
            type : 'snapshot',
            name : 'Second',
        })
    } finally {
        fixture.cleanup()
    }
})

test('restoreSnapshot from Command Palette (no arg) shows QuickPick and restores selected snapshot', async() => {
    const fixture = createWorkspaceFixture(['state_snapshot_1.vscdb', 'state_snapshot_2.vscdb'])

    try {
        vscodeStub.__test.setQuickPickHandler((items: any[]) => items[1])

        await fixture.restoreCommand()

        assert.equal(vscodeStub.__test.quickPickCalls.length, 1)
        assert.deepEqual(
            vscodeStub.__test.quickPickCalls[0].items.map((item: any) => ({
                label       : item.label,
                description : item.description,
                file        : item.file,
            })),
            [
                {label: 'First', description: 'state_snapshot_1.vscdb', file: 'state_snapshot_1.vscdb'},
                {label: 'Second', description: 'state_snapshot_2.vscdb', file: 'state_snapshot_2.vscdb'},
            ],
        )
        assert.equal(vscodeStub.__test.errorMessages.length, 0)
        assert.equal(fixture.relaunchCalls.length, 1)
        assert.deepEqual(fixture.relaunchCalls[0], {
            op : {
                type   : 'copy',
                source : path.join(fixture.rootDir, 'state_snapshot_2.vscdb'),
                dest   : path.join(fixture.rootDir, 'state.vscdb'),
            },
            marker : {
                type : 'snapshot',
                name : 'Second',
            },
        })
    } finally {
        fixture.cleanup()
    }
})

test('restoreSnapshot from Command Palette exits cleanly when user cancels QuickPick', async() => {
    const fixture = createWorkspaceFixture(['state_snapshot_1.vscdb'])

    try {
        vscodeStub.__test.setQuickPickHandler(() => undefined)

        await fixture.restoreCommand()

        assert.equal(vscodeStub.__test.quickPickCalls.length, 1)
        assert.equal(vscodeStub.__test.warningMessages.length, 0)
        assert.equal(vscodeStub.__test.errorMessages.length, 0)
        assert.equal(fixture.relaunchCalls.length, 0)
    } finally {
        fixture.cleanup()
    }
})

test('restoreSnapshot from Command Palette handles empty snapshot list cleanly', async() => {
    const fixture = createWorkspaceFixture([])

    try {
        await util.updateList([])

        await fixture.restoreCommand()

        assert.equal(vscodeStub.__test.quickPickCalls.length, 0)
        assert.equal(vscodeStub.__test.errorMessages.length, 0)
        assert.equal(vscodeStub.__test.infoMessages.length, 1)
        assert.match(vscodeStub.__test.infoMessages[0], /No layout snapshots found/i)
        assert.equal(fixture.relaunchCalls.length, 0)
    } finally {
        fixture.cleanup()
    }
})

test('restoreSnapshot still rejects non-bare snapshot file names', async() => {
    const fixture = createWorkspaceFixture(['state_snapshot_1.vscdb'])

    try {
        await fixture.restoreCommand('../state_snapshot_1.vscdb')

        assert.equal(vscodeStub.__test.quickPickCalls.length, 0)
        assert.equal(vscodeStub.__test.errorMessages.length, 1)
        assert.match(vscodeStub.__test.errorMessages[0], /invalid snapshot file name/)
        assert.equal(fixture.relaunchCalls.length, 0)
    } finally {
        fixture.cleanup()
    }
})

test('restoreSnapshot rejects explicitly passed empty object without opening QuickPick', async() => {
    const fixture = createWorkspaceFixture(['state_snapshot_1.vscdb'])

    try {
        await fixture.restoreCommand({})

        assert.equal(vscodeStub.__test.quickPickCalls.length, 0)
        assert.equal(vscodeStub.__test.errorMessages.length, 1)
        assert.match(vscodeStub.__test.errorMessages[0], /invalid snapshot file name/)
        assert.equal(fixture.relaunchCalls.length, 0)
    } finally {
        fixture.cleanup()
    }
})

test('restoreSnapshot sanitizes malformed saveEditorLayout.list entries', async() => {
    const fixture = createWorkspaceFixture(['state_snapshot_nameless.vscdb', 'state_snapshot_valid.vscdb'])

    try {
        await util.updateList([
            null,
            {name: 'Missing File'},
            {file: '   ', name: 'Blank File'},
            {file: 'state_snapshot_nameless.vscdb'},
            {file: 'state_snapshot_valid.vscdb', name: 'Valid Layout'},
        ] as any)

        vscodeStub.__test.setQuickPickHandler((items: any[]) => items[0])

        await fixture.restoreCommand()

        assert.equal(vscodeStub.__test.quickPickCalls.length, 1)
        assert.deepEqual(
            vscodeStub.__test.quickPickCalls[0].items.map((item: any) => ({
                label       : item.label,
                description : item.description,
                file        : item.file,
            })),
            [
                {
                    label       : 'state_snapshot_nameless.vscdb',
                    description : 'state_snapshot_nameless.vscdb',
                    file        : 'state_snapshot_nameless.vscdb',
                },
                {
                    label       : 'Valid Layout',
                    description : 'state_snapshot_valid.vscdb',
                    file        : 'state_snapshot_valid.vscdb',
                },
            ],
        )
        assert.equal(vscodeStub.__test.errorMessages.length, 0)
        assert.equal(fixture.relaunchCalls.length, 1)
        assert.deepEqual(fixture.relaunchCalls[0], {
            op : {
                type   : 'copy',
                source : path.join(fixture.rootDir, 'state_snapshot_nameless.vscdb'),
                dest   : path.join(fixture.rootDir, 'state.vscdb'),
            },
            marker : {
                type : 'snapshot',
                name : 'state_snapshot_nameless.vscdb',
            },
        })
    } finally {
        fixture.cleanup()
    }
})

test('restoreSnapshot shows empty message when all saveEditorLayout.list entries are malformed', async() => {
    const fixture = createWorkspaceFixture([])

    try {
        await util.updateList([null, {}, {file: ''}, {name: 'No File'}] as any)

        await fixture.restoreCommand()

        assert.equal(vscodeStub.__test.quickPickCalls.length, 0)
        assert.equal(vscodeStub.__test.errorMessages.length, 0)
        assert.equal(vscodeStub.__test.infoMessages.length, 1)
        assert.match(vscodeStub.__test.infoMessages[0], /No layout snapshots found/i)
        assert.equal(fixture.relaunchCalls.length, 0)
    } finally {
        fixture.cleanup()
    }
})

test('package.json exposes editorLayout.restoreSnapshot in Command Palette', () => {
    const pkgPath = path.resolve(import.meta.dirname, '..', 'package.json')
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))

    const restoreCmd = pkg.contributes.commands.find(
        (cmd: {command: string}) => cmd.command === 'editorLayout.restoreSnapshot',
    )
    assert.ok(restoreCmd, 'editorLayout.restoreSnapshot should exist in contributes.commands')
    assert.notEqual(restoreCmd.when, 'false')

    const paletteEntry = pkg.contributes.menus.commandPalette.find(
        (entry: {command: string}) => entry.command === 'editorLayout.restoreSnapshot',
    )
    assert.equal(paletteEntry, undefined, 'editorLayout.restoreSnapshot should not be hidden in commandPalette')
})
