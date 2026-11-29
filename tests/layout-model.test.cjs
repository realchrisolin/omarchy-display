// Run with: node --test tests/
const test = require("node:test")
const assert = require("node:assert/strict")
const Model = require("../LayoutModel.js")

const laptop = {
  name: "eDP-1",
  description: "Lenovo Group Limited 0x8AB1",
  width: 3072, height: 1920, scale: 2, transform: 0,
  x: 0, y: 0, focused: true, disabled: false, mirrorOf: "none"
}
const ultrawide = {
  name: "HDMI-A-1",
  description: "AOC U34V5C XYZ1234567890",
  width: 3440, height: 1440, scale: 1, transform: 0,
  x: 1536, y: 0, focused: false, disabled: false, mirrorOf: "none"
}
const portrait = {
  name: "DP-2",
  description: "Dell Inc. DELL P2419H ABC123",
  width: 1920, height: 1080, scale: 1, transform: 1,
  x: 4976, y: 0, focused: false, disabled: false, mirrorOf: "none"
}

test("monitorKey prefers the description and falls back to the output name", () => {
  assert.equal(Model.monitorKey(laptop), "Lenovo Group Limited 0x8AB1")
  assert.equal(Model.monitorKey({ name: "HDMI-A-2", description: "  " }), "HDMI-A-2")
})

test("logicalSize applies scale and rotation", () => {
  assert.deepEqual(Model.logicalSize(laptop), { w: 1536, h: 960 })
  assert.deepEqual(Model.logicalSize(portrait), { w: 1080, h: 1920 })
})

test("computePositions packs from saved scale, not stale live scale", () => {
  const edp = { ...laptop, name: "eDP-1", description: "Chimei", width: 1920, height: 1080, scale: 1, transform: 0, x: 0 }
  const usb = { ...portrait, name: "DP-2", description: "BOE Display L56051794302", width: 1920, height: 1080, scale: 1, transform: 0, x: 1920 }
  const settings = {
    [Model.monitorKey(edp)]: { scale: 1 },
    [Model.monitorKey(usb)]: { scale: 1.5 }
  }
  const positions = Model.computePositions([edp, usb], [Model.monitorKey(edp), Model.monitorKey(usb)], {}, settings)
  const byName = Object.fromEntries(positions.map(p => [p.name, p]))
  assert.equal(byName["eDP-1"].x, 0)
  assert.equal(byName["DP-2"].x, 1920)
  const both = Model.computePositions([edp, usb], [Model.monitorKey(edp), Model.monitorKey(usb)], {}, {
    [Model.monitorKey(edp)]: { scale: 1.5 },
    [Model.monitorKey(usb)]: { scale: 1.5 }
  })
  assert.equal(Object.fromEntries(both.map(p => [p.name, p]))["DP-2"].x, 1280)
})

test("physicalReloadLua position matches JSON scale", () => {
  const edp = { name: "eDP-1", description: "Chimei Innolux Corporation 0x14E7", width: 1920, height: 1080, scale: 1, transform: 0, x: 0, disabled: false, mirrorOf: "none" }
  const usb = { name: "DP-2", description: "BOE Display L56051794302", width: 1920, height: 1080, scale: 1, transform: 2, x: 1920, disabled: false, mirrorOf: "none" }
  const lua = Model.physicalReloadLua([edp, usb], {
    order: [Model.monitorKey(edp), Model.monitorKey(usb)],
    monitors: {
      [Model.monitorKey(edp)]: { scale: 1, transform: 0 },
      [Model.monitorKey(usb)]: { scale: 1.5, transform: 2 }
    }
  })
  assert.match(lua, /output = "DP-2".*position = "1920x0".*scale = 1\.5/)
})

test("physicalReloadLua follows JSON order (USB-C left of eDP)", () => {
  const edp = { name: "eDP-1", description: "Chimei Innolux Corporation 0x14E7", width: 1920, height: 1080, scale: 1, transform: 0, x: 0, disabled: false, mirrorOf: "none" }
  const usb = { name: "DP-2", description: "BOE Display L56051794302", width: 1920, height: 1080, scale: 1, transform: 2, x: 1920, disabled: false, mirrorOf: "none" }
  const lua = Model.physicalReloadLua([edp, usb], {
    order: [Model.monitorKey(usb), Model.monitorKey(edp)],
    monitors: {
      [Model.monitorKey(edp)]: { scale: 1, transform: 0 },
      [Model.monitorKey(usb)]: { scale: 1, transform: 2 }
    }
  })
  assert.match(lua, /output = "DP-2".*position = "0x0"/)
  assert.match(lua, /output = "eDP-1".*position = "1920x0"/)
})

test("tilesFromMonitors uses saved scale for tile size", () => {
  const usb = { name: "DP-2", description: "BOE Display L56051794302", width: 1920, height: 1080, scale: 1, transform: 0, x: 1920, disabled: false, mirrorOf: "none" }
  const tiles = Model.tilesFromMonitors([usb], {}, { [Model.monitorKey(usb)]: { scale: 1.5 } })
  assert.equal(tiles[0].w, 1280)
})

test("disabled and mirrored monitors are not arranged", () => {
  assert.equal(Model.isArrangeable({ ...ultrawide, disabled: true }), false)
  assert.equal(Model.isArrangeable({ ...ultrawide, mirrorOf: "eDP-1" }), false)
  assert.equal(Model.isArrangeable(ultrawide), true)
})

const virt = {
  name: "persistent-miracast",
  description: "",
  width: 1920, height: 1080, scale: 1, transform: 0,
  x: -1920, y: 0, focused: false, disabled: false, mirrorOf: "none"
}

test("Miracast virtual heads pack in the row, not as hl.monitor targets", () => {
  assert.equal(Model.isVirtualHead(virt), true)
  assert.equal(Model.isArrangeable(virt), false)
  assert.equal(Model.isPackable(virt), true)
  const parked = { ...virt, x: -12000 }
  assert.equal(Model.isParkedVirtual(parked), true)
  const order = [Model.monitorKey(laptop), Model.monitorKey(ultrawide), "persistent-miracast"]
  const positions = Model.computePositions([laptop, virt, ultrawide], order)
  assert.deepEqual(positions.map(p => p.name), ["eDP-1", "HDMI-A-1", "persistent-miracast"])
  assert.equal(positions.find(p => p.name === "persistent-miracast").x, 1536 + 3440)
  const tiles = Model.tilesFromMonitors([laptop, virt, ultrawide], {}, {}, order)
  assert.equal(tiles.find(t => t.virtual).x, 1536 + 3440)
  const lua = Model.physicalReloadLua([laptop, virt, ultrawide], { order, monitors: {} })
  assert.equal(/output = "persistent-miracast"/.test(lua), false)
})

test("migrateLayoutOrder appends Miracast to the right of hardware", () => {
  const edp = { name: "eDP-1", description: "Chimei Innolux Corporation 0x14E7", width: 1920, height: 1080, scale: 1, transform: 0, x: 1920, y: 0, disabled: false, mirrorOf: "none" }
  const usb = { name: "DP-1", description: "BOE Display L56051794302", width: 1920, height: 1080, scale: 1, transform: 2, x: 0, y: 0, disabled: false, mirrorOf: "none" }
  const layout = { order: [Model.monitorKey(usb), Model.monitorKey(edp)], monitors: {} }
  const next = Model.migrateLayoutOrder(layout, [edp, usb, virt])
  assert.deepEqual(next.order[next.order.length - 1], "persistent-miracast")
  const serialized = JSON.parse(Model.serializeLayout(next))
  assert.ok(serialized.order.includes("persistent-miracast"))
  const keys = next.order.slice()
  const stepped = Model.withRowPosition(next, "persistent-miracast", keys, keys.indexOf("persistent-miracast") - 1)
  assert.equal(stepped.order.indexOf("persistent-miracast"), keys.indexOf("persistent-miracast") - 1)
  const tiles = Model.tilesFromMonitors([edp, usb, virt], {}, {}, next.order)
  const tv = tiles.find(t => t.virtual)
  const laptopTile = tiles.find(t => t.name === "eDP-1")
  assert.equal(tv.x, laptopTile.x + laptopTile.w)
})

test("kenya Hyprland disabled=true on a live eDP is still arranged", () => {
  const edp = {
    ...laptop,
    disabled: true,
    dpmsStatus: true,
    focused: true,
    width: 1920,
    height: 1080,
  }
  assert.equal(Model.isPresenting(edp), true)
  assert.equal(Model.isArrangeable(edp), true)
  const externalOnly = { ...edp, focused: false }
  assert.equal(Model.isPresenting(externalOnly), false)
  const rows = Model.displayRows([externalOnly])
  assert.equal(rows.displays[0].enabled, false)
  const tiles = Model.tilesFromMonitors([edp, virt], {}, {}, ["eDP-1", "persistent-miracast"])
  assert.deepEqual(tiles.map(t => t.name), ["eDP-1", "persistent-miracast"])
})

test("tileLabel is a truncated vendor/model; tilePort is the DRM connector", () => {
  assert.equal(Model.tileLabel(laptop), "Lenovo Group")
  assert.equal(Model.tilePort(laptop), "(eDP-1)")
  const named = { ...ultrawide, make: "AOC", model: "U34V5C" }
  assert.equal(Model.tileLabel(named), "AOC U34V5C")
  assert.equal(Model.tilePort(named), "(HDMI-1)")
  assert.equal(Model.tilePort({ name: "DP-3" }), "(DP-3)")
  assert.equal(Model.tilePort({ name: "HDMI-A-0" }), "(HDMI-0)")
  assert.equal(Model.tilePort({ name: "DVI-D-0" }), "(DVI-0)")
  const long = { make: "Chimei Innolux ExtraWide Panel Corporation", model: "0x14E7", name: "eDP-1" }
  assert.equal(Model.tileLabel(long, null, 99), "Chimei Innolux ExtraWide Panel")
  assert.equal(Model.tileLabel(long).length, 18)
  assert.match(Model.tileLabel(long), /…$/)
})

test("additionalDetailsRows pairs EDID advertised with Hyprland current", () => {
  const m = {
    name: "DP-1",
    width: 1920, height: 1080, scale: 1, transform: 0, x: 0, y: 0,
    physicalWidth: 330, physicalHeight: 220,
    refreshRate: 60, currentFormat: "XRGB8888",
    colorManagementPreset: "srgb", vrr: false,
    hardwareDetails: { hdr: true, bt2020: true, vrrCapable: false }
  }
  const edid = {
    bitDepth: 10, srgbDefault: true, hdrStatic: true, year: 2025, week: 20,
    mfgId: "BOE", productCode: 9558, rangeHz: { min: 40, max: 65 },
    audio: [{ format: "LPCM", channels: 2 }]
  }
  const rows = Object.fromEntries(Model.additionalDetailsRows(m, edid).map(r => [r.label, r]))
  assert.equal(rows["Bit depth"].current, "8-bit")
  assert.equal(rows["Bit depth"].advertised, "10-bit")
  assert.equal(rows.HDR.current, "Off")
  assert.equal(rows.HDR.advertised, "Capable")
  assert.equal(rows["Color space"].current, "sRGB")
  assert.equal(rows["Color space"].advertised, "BT.2020")
  assert.equal(rows.Refresh.current, "60 Hz")
  assert.equal(rows.Refresh.advertised, "40–65 Hz")
  assert.equal(rows.Audio.advertised, "2ch LPCM")
  assert.equal(rows.Made.advertised, "Week 20, 2025")
  assert.equal(rows["Product code"].advertised, "BOE 0x2556")
  assert.equal(Model.additionalDetailsRows({ name: "persistent-miracast", miracast: true }, edid).length, 0)
})

test("DP stays DP unless Type-C sysfs marks the connector usb", () => {
  const hdmi = { ...ultrawide, name: "HDMI-A-1", make: "AOC", model: "Display" }
  const usb1 = { ...portrait, name: "DP-1", make: "BOE", model: "Display", description: "BOE Display L56051794302", portKind: "usb" }
  const usb2 = { ...portrait, name: "DP-2", make: "BOE", model: "Display", description: "BOE Display other", x: 3840, portKind: "usb" }
  const fullDp = { ...portrait, name: "DP-3", make: "Dell Inc.", model: "DELL P2419H", x: 5760 }
  const list = Model.withPortKinds([laptop, usb1, usb2, hdmi, fullDp], { "DP-1": "usb", "DP-2": "usb", "DP-3": "dp", "HDMI-A-1": "hdmi" })
  assert.equal(Model.tileLabel(usb1, list), "BOE Display")
  assert.equal(Model.tilePort(list[1]), "(USB-1)")
  assert.equal(Model.tilePort(list[2]), "(USB-2)")
  assert.equal(Model.tilePort(list[3]), "(HDMI-1)")
  assert.equal(Model.tilePort(list[4]), "(DP-3)")
  assert.equal(Model.tilePort({ name: "persistent-miracast" }), "(Virtual)")
  const tiles = Model.tilesFromMonitors(list)
  const byName = Object.fromEntries(tiles.map(t => [t.name, t]))
  assert.equal(byName["eDP-1"].port, "(eDP-1)")
  assert.equal(byName["DP-1"].port, "(USB-1)")
  assert.equal(byName["DP-2"].port, "(USB-2)")
  assert.equal(byName["HDMI-A-1"].port, "(HDMI-1)")
  assert.equal(byName["DP-3"].port, "(DP-3)")
})

// Desktop: two identical monitors, no built-in panel.
const dell = (name, x, serial) => ({
  name,
  description: serial ? "Dell Inc. DELL P2419H " + serial : "Dell Inc. DELL P2419H",
  make: "Dell Inc.", model: "DELL P2419H", serial: serial || "",
  width: 1920, height: 1080, scale: 1, transform: 0,
  x, y: 0, focused: false, disabled: false, mirrorOf: "none"
})

test("desktop: identical models get distinct labels and keys", () => {
  const tiles = Model.tilesFromMonitors([dell("DP-1", 0, "S1"), dell("DP-2", 1920, "S2")])
  assert.deepEqual(tiles.map(t => t.label), ["DELL P2419H", "DELL P2419H"])
  assert.deepEqual(tiles.map(t => t.port), ["(DP-1)", "(DP-2)"])
  assert.deepEqual(tiles.map(t => t.key), ["Dell Inc. DELL P2419H S1", "Dell Inc. DELL P2419H S2"])
  assert.ok(tiles.every(t => !t.internal))
})

test("desktop: identical monitors without serials are keyed by port", () => {
  const a = dell("DP-1", 0), b = dell("DP-2", 1920)
  const tiles = Model.tilesFromMonitors([a, b])
  assert.deepEqual(tiles.map(t => t.key), ["DP-1", "DP-2"])
  const positions = Model.computePositions([a, b], ["DP-2", "DP-1"])
  assert.deepEqual(positions.map(p => [p.name, p.x]), [["DP-2", 0], ["DP-1", 1920]])
})

test("desktop: three monitors reorder from the saved order", () => {
  const monitors = [dell("DP-1", 0, "S1"), dell("DP-2", 1920, "S2"), { ...ultrawide, x: 3840 }]
  const order = [Model.monitorKey(ultrawide), "Dell Inc. DELL P2419H S2", "Dell Inc. DELL P2419H S1"]
  const positions = Model.computePositions(monitors, order)
  assert.deepEqual(positions.map(p => [p.name, p.x]), [["HDMI-A-1", 0], ["DP-2", 3440], ["DP-1", 5360]])
})

test("parseOrder tolerates missing or malformed files", () => {
  assert.deepEqual(Model.parseOrder(""), [])
  assert.deepEqual(Model.parseOrder("not json"), [])
  assert.deepEqual(Model.parseOrder('{"order": ["a", 3, "", "b"]}'), ["a", "b"])
  assert.deepEqual(Model.parseOrder(Model.serializeOrder(["x", "y"])), ["x", "y"])
})

test("mergeOrder keeps remembered monitors that are unplugged", () => {
  assert.deepEqual(Model.mergeOrder(["b", "a"], ["a", "c", "b"]), ["b", "a", "c"])
})

test("computePositions follows the saved order", () => {
  const order = [Model.monitorKey(ultrawide), Model.monitorKey(laptop)]
  const positions = Model.computePositions([laptop, ultrawide], order)
  assert.deepEqual(positions.map(p => [p.name, p.x, p.y]), [["HDMI-A-1", 0, 0], ["eDP-1", 3440, 0]])
  assert.ok(positions.every(p => p.changed))
})

test("computePositions reports nothing changed when the layout already matches", () => {
  const order = [Model.monitorKey(laptop), Model.monitorKey(ultrawide)]
  const positions = Model.computePositions([ultrawide, laptop], order)
  assert.deepEqual(positions.map(p => [p.name, p.x]), [["eDP-1", 0], ["HDMI-A-1", 1536]])
  assert.ok(positions.every(p => !p.changed))
})

test("unknown monitors go to the right, keeping their current order", () => {
  const order = [Model.monitorKey(ultrawide)]
  const positions = Model.computePositions([portrait, laptop, ultrawide], order)
  assert.deepEqual(positions.map(p => p.name), ["HDMI-A-1", "eDP-1", "DP-2"])
  assert.deepEqual(positions.map(p => p.x), [0, 3440, 4976])
})

test("computePositions accepts output names in the order file", () => {
  const positions = Model.computePositions([laptop, ultrawide], ["HDMI-A-1", "eDP-1"])
  assert.deepEqual(positions.map(p => p.name), ["HDMI-A-1", "eDP-1"])
})

test("computePositions skips mirrored monitors", () => {
  const mirror = { ...portrait, mirrorOf: "eDP-1" }
  const positions = Model.computePositions([laptop, ultrawide, mirror], [])
  assert.deepEqual(positions.map(p => p.name), ["eDP-1", "HDMI-A-1"])
})

test("positionsToLua emits position-only monitor rules", () => {
  const lua = Model.positionsToLua([{ name: "eDP-1", x: 0, y: 0 }, { name: "HDMI-A-1", x: 1536, y: 0 }])
  assert.equal(lua,
    'hl.monitor({ output = "eDP-1", position = "0x0" })\n' +
    'hl.monitor({ output = "HDMI-A-1", position = "1536x0" })')
})

test("positionsToLua stages monitors before moving them into place", () => {
  const positions = [{ name: "HDMI-A-1", x: 0, y: 0 }, { name: "eDP-1", x: 3440, y: 0 }]
  const lines = Model.positionsToLua(positions, 4976).split("\n")
  assert.deepEqual(lines, [
    'hl.monitor({ output = "HDMI-A-1", position = "4976x0" })',
    'hl.monitor({ output = "eDP-1", position = "8416x0" })',
    'hl.monitor({ output = "HDMI-A-1", position = "0x0" })',
    'hl.monitor({ output = "eDP-1", position = "3440x0" })'
  ])
})

test("positionsToLua omits an already-placed Miracast head so eDP can unstack", () => {
  const edp = { name: "eDP-1", description: "Chimei", width: 1920, height: 1080, scale: 1, transform: 0, x: 0, y: 0, disabled: false, mirrorOf: "none" }
  const tv = { name: "persistent-miracast", width: 1920, height: 1080, scale: 1, transform: 0, x: 0, y: 0, miracast: true }
  const positions = Model.computePositions([edp, tv], ["persistent-miracast", "Chimei"])
  const lua = Model.positionsToLua(positions, Model.stagingX([edp, tv], positions))
  assert.equal(/persistent-miracast/.test(lua), false)
  assert.match(lua, /eDP-1/)
  assert.ok(Model.packableOverlap([edp, tv]))
})

test("connect lands eDP off the origin before a new Miracast head is created", () => {
  const edp = {
    name: "eDP-1",
    description: "Chimei Innolux Corporation 0x14E7",
    width: 1920, height: 1080, scale: 1, transform: 0,
    x: 0, y: 0, disabled: true, dpmsStatus: true, focused: true, mirrorOf: "none"
  }
  const layout = {
    order: ["persistent-miracast", "Chimei Innolux Corporation 0x14E7"],
    monitors: {},
    stack: {}
  }
  const lua = Model.landingLuaForConnect([edp], layout, {
    name: "persistent-miracast", width: 1920, height: 1080, scale: 1
  })
  assert.equal(lua, 'hl.monitor({ output = "eDP-1", position = "1920x0" })')
  assert.equal(Model.boxHitsPackable([edp], { x: 0, y: 0, w: 1920, h: 1080 }, "persistent-miracast"), true)
})

test("a head already at 0x0 does not count as hitting itself once eDP has moved", () => {
  const edp = {
    name: "eDP-1", description: "Chimei Innolux Corporation 0x14E7",
    width: 1920, height: 1080, scale: 1, transform: 0,
    x: 1920, y: 0, disabled: true, dpmsStatus: true, focused: true, mirrorOf: "none"
  }
  const tv = {
    name: "persistent-miracast", width: 1920, height: 1080, scale: 1, transform: 0,
    x: 0, y: 0, disabled: true, dpmsStatus: true, focused: false, mirrorOf: "none", miracast: true
  }
  const layout = { order: ["persistent-miracast", edp.description], monitors: {}, stack: {} }
  assert.equal(Model.landingLuaForConnect([edp, tv], layout, { name: tv.name, width: 1920, height: 1080, scale: 1 }), "")
  assert.equal(Model.boxHitsPackable([edp, tv], { x: 0, y: 0, w: 1920, h: 1080 }, tv.name), false)
  assert.equal(Model.boxHitsPackable([{ ...edp, x: 0 }, tv], { x: 0, y: 0, w: 1920, h: 1080 }, tv.name), true)
})

test("a reconnect does not teleport a cursor that is already on the laptop", () => {
  const edp = { name: "eDP-1", x: 1920, y: 0, width: 1920, height: 1080, scale: 1, transform: 0 }
  const tv = { name: "persistent-miracast", x: 0, y: 0, width: 1920, height: 1080, scale: 1, transform: 0, miracast: true }
  assert.equal(Model.cursorRescue([edp, tv], { x: 2709, y: 481 }, "eDP-1"), null)
  assert.equal(Model.cursorRescue(
    [{ ...edp, x: 0, disabled: true, dpmsStatus: true, focused: true }, { ...tv, x: 0, disabled: true, dpmsStatus: true }],
    { x: 800, y: 400 },
    "eDP-1"
  ), null)
})

test("a cursor on the Miracast head returns to the same spot on the laptop", () => {
  const edp = { name: "eDP-1", x: 1920, y: 0, width: 1920, height: 1080, scale: 1, transform: 0 }
  const tv = { name: "persistent-miracast", x: 0, y: 0, width: 1920, height: 1080, scale: 1, transform: 0, miracast: true }
  assert.deepEqual(Model.cursorRescue([edp, tv], { x: 400, y: 200 }, "eDP-1"), { x: 2320, y: 200, monitor: "eDP-1" })
})

test("a cursor on the parked head leaves a disabled laptop for the visible panel", () => {
  const edp = { name: "eDP-1", x: 0, y: 0, width: 1920, height: 1080, scale: 1, transform: 0, disabled: true, focused: false }
  const hdmi = { name: "HDMI-A-1", x: 1920, y: 0, width: 1920, height: 1080, scale: 1, transform: 0, disabled: false, focused: true }
  const parked = { name: "persistent-miracast", x: -12000, y: 0, width: 1920, height: 1080, scale: 1, transform: 0, disabled: false, miracast: true }
  assert.deepEqual(Model.rescueParkedCursor([edp, hdmi, parked], { x: -11000, y: 200 }), { x: 2920, y: 200, monitor: "HDMI-A-1" })
  assert.equal(Model.rescueParkedCursor([edp, hdmi, { ...parked, x: 1536 }], { x: 1600, y: 200 }), null)
})

test("sliding eDP keeps the cursor on the same laptop pixel", () => {
  const edp = { name: "eDP-1", width: 1920, height: 1080, scale: 1, transform: 0 }
  const tv = { name: "persistent-miracast", width: 1920, height: 1080, scale: 1, transform: 0, miracast: true }
  assert.deepEqual(
    Model.cursorFollow([{ ...edp, x: 0, y: 0 }, { ...tv, x: 0, y: 0 }], [{ ...edp, x: 1920, y: 0 }, { ...tv, x: 0, y: 0 }], { x: 800, y: 400 }),
    { x: 2720, y: 400 }
  )
  assert.equal(
    Model.cursorFollow([{ ...edp, x: 1920, y: 0 }, { ...tv, x: 0, y: 0 }], [{ ...edp, x: 1920, y: 0 }, { ...tv, x: -12000, y: 0 }], { x: 2500, y: 100 }),
    null
  )
})

test("a Miracast move comes after eDP has landed, so a rejected head cannot abort it", () => {
  const edp = { name: "eDP-1", description: "Chimei", width: 1920, height: 1080, scale: 1, transform: 0, x: 0, y: 0, disabled: false, mirrorOf: "none" }
  const tv = { name: "persistent-miracast", width: 1920, height: 1080, scale: 1, transform: 0, x: 1920, y: 0, miracast: true }
  const positions = Model.computePositions([edp, tv], ["persistent-miracast", "Chimei"])
  const lines = Model.positionsToLua(positions, Model.stagingX([edp, tv], positions)).split("\n")
  const edpFinal = lines.findLastIndex(line => line.includes('"eDP-1"') && line.includes('"1920x0"'))
  const tvLine = lines.findIndex(line => line.includes("persistent-miracast"))
  assert.ok(edpFinal >= 0)
  assert.ok(tvLine > edpFinal)
  assert.ok(positions.some(p => p.name === "persistent-miracast" && p.changed))
})

test("staged moves never overlap, whichever way the monitors swap", () => {
  const overlaps = (rects) => rects.some((a, i) => rects.some((b, j) =>
    i < j && a.x < b.x + b.w && b.x < a.x + a.w))
  for (const order of [["HDMI-A-1", "eDP-1"], ["eDP-1", "HDMI-A-1"]]) {
    for (const start of [[laptop, ultrawide], [{ ...laptop, x: 3440 }, { ...ultrawide, x: 0 }]]) {
      const positions = Model.computePositions(start, order)
      const staging = Model.stagingX(start, positions)
      const state = Object.fromEntries(start.map(m => [m.name, { x: m.x, w: Model.logicalSize(m).w }]))
      for (const line of Model.positionsToLua(positions, staging).split("\n")) {
        const [, name, x] = line.match(/output = "([^"]+)", position = "(-?\d+)x/)
        state[name].x = Number(x)
        assert.equal(overlaps(Object.values(state)), false, line)
      }
    }
  }
})

test("positionsToLua parks unplugged outputs beside the layout", () => {
  const positions = [{ name: "eDP-1", x: 0, y: 0 }]
  const parked = Model.parkedOutputs(["HDMI-A-1", "eDP-1"], positions)
  assert.deepEqual(parked, ["HDMI-A-1"])
  assert.equal(Model.positionsToLua(positions, null, parked),
    'hl.monitor({ output = "eDP-1", position = "0x0" })\n' +
    'hl.monitor({ output = "HDMI-A-1", position = "auto-right" })')
})

test("positionsToLua escapes quotes in output names", () => {
  assert.match(Model.positionsToLua([{ name: 'a"b', x: 0, y: 0 }]), /output = "a\\"b"/)
})

test("moveItem moves without mutating and ignores invalid moves", () => {
  const list = ["a", "b", "c"]
  assert.deepEqual(Model.moveItem(list, 0, 2), ["b", "c", "a"])
  assert.deepEqual(Model.moveItem(list, 2, 0), ["c", "a", "b"])
  assert.deepEqual(Model.moveItem(list, 1, 5), list)
  assert.deepEqual(list, ["a", "b", "c"])
})

test("dropIndex lets a wide tile pass a narrow one", () => {
  // Built-in (narrow) on the left, ultrawide on the right, as in the preview.
  const tiles = [{ left: 0, width: 100 }, { left: 106, width: 224 }]
  // The ultrawide's center can never reach the left of the narrow tile's
  // center inside the preview, but its left edge can.
  assert.equal(Model.dropIndex(tiles, 1, -60), 0)
  assert.equal(Model.dropIndex(tiles, 1, -40), 1)
  assert.equal(Model.dropIndex(tiles, 0, 110), 0)
  assert.equal(Model.dropIndex(tiles, 0, 125), 1)
})

test("dropIndex handles three tiles and zero offset", () => {
  const tiles = [{ left: 0, width: 100 }, { left: 110, width: 100 }, { left: 220, width: 100 }]
  assert.equal(Model.dropIndex(tiles, 0, 0), 0)
  assert.equal(Model.dropIndex(tiles, 0, 120), 1)
  assert.equal(Model.dropIndex(tiles, 0, 230), 2)
  assert.equal(Model.dropIndex(tiles, 2, -230), 0)
})

test("cleanSettings keeps only valid fields and normalizes scale", () => {
  assert.deepEqual(Model.cleanSettings({ mode: "3440x1440@99.98", scale: 1.256, transform: 1, vrr: 1 }),
    { mode: "3440x1440@99.98", scale: 1.26, transform: 1, vrr: 1 })
  assert.deepEqual(Model.cleanSettings({ bitdepth: 10, cm: "hdr" }), { bitdepth: 10, cm: "hdr" })
  assert.deepEqual(Model.cleanSettings({ bitdepth: 12, cm: "nope" }), {})
  assert.deepEqual(Model.cleanSettings({ mode: "3440x1440@60" }), { mode: "3440x1440@60" })
})

test("cleanSettings drops invalid fields and garbage", () => {
  assert.deepEqual(Model.cleanSettings({ mode: "not a mode", scale: 0, transform: 8, vrr: 3 }), {})
  assert.deepEqual(Model.cleanSettings({ mode: "3440x1440@99.98Hz" }), {}) // saved format has no "Hz"
  assert.deepEqual(Model.cleanSettings({ scale: -1 }), {})
  assert.deepEqual(Model.cleanSettings({ scale: 11 }), {})
  assert.deepEqual(Model.cleanSettings({ scale: 10 }), { scale: 10 })
  assert.deepEqual(Model.cleanSettings({ transform: -1 }), {})
  assert.deepEqual(Model.cleanSettings({ transform: 1.5 }), {})
  assert.deepEqual(Model.cleanSettings(null), {})
  assert.deepEqual(Model.cleanSettings("garbage"), {})
  assert.deepEqual(Model.cleanSettings([1, 2, 3]), {})
})

test("parseLayout tolerates invalid JSON and drops invalid monitor fields", () => {
  assert.deepEqual(Model.parseLayout(""), { order: [], monitors: {}, withExternal: "extend", stack: {} })
  assert.deepEqual(Model.parseLayout("not json"), { order: [], monitors: {}, withExternal: "extend", stack: {} })
  assert.deepEqual(Model.parseLayout('{"order": ["a"], "monitors": "nope"}'), { order: ["a"], monitors: {}, withExternal: "extend", stack: {} })
  const parsed = Model.parseLayout(JSON.stringify({
    order: ["a", "b"],
    monitors: {
      a: { mode: "3440x1440@99.98", scale: 5, garbage: true },
      b: { scale: -5 } // cleans to {} entirely
    }
  }))
  assert.deepEqual(parsed, { order: ["a", "b"], monitors: { a: { mode: "3440x1440@99.98", scale: 5 } }, withExternal: "extend", stack: {} })
})

test("serializeOrder output is unchanged", () => {
  assert.equal(Model.serializeOrder(["x", "y"]), '{\n  "order": [\n    "x",\n    "y"\n  ]\n}\n')
  assert.equal(Model.parseOrder(Model.serializeOrder(["x", "y"])) && true, true)
})

test("serializeLayout omits monitors when empty and round-trips otherwise", () => {
  assert.equal(Model.serializeLayout({ order: ["a"], monitors: {} }), Model.serializeOrder(["a"]))
  const layout = { order: ["a"], monitors: { a: { scale: 1.25 } }, withExternal: "mirror", stack: { b: { on: "a", side: "above" } } }
  assert.deepEqual(Model.parseLayout(Model.serializeLayout(layout)), layout)
})

test("withMonitorSettings merges without mutating and removes null fields", () => {
  const layout = { order: ["a"], monitors: { a: { mode: "1920x1080@60", scale: 1.25 } } }
  const removed = Model.withMonitorSettings(layout, "a", { scale: null })
  assert.deepEqual(removed.monitors.a, { mode: "1920x1080@60" })
  assert.deepEqual(layout.monitors.a, { mode: "1920x1080@60", scale: 1.25 }) // original untouched

  const cleared = Model.withMonitorSettings(layout, "a", { mode: null, scale: null })
  assert.equal(cleared.monitors.a, undefined)

  const created = Model.withMonitorSettings({ order: [], monitors: {} }, "b", { transform: 1 })
  assert.deepEqual(created.monitors, { b: { transform: 1 } })
})

test("parseMode accepts the hyprctl and saved-settings mode spellings", () => {
  assert.deepEqual(Model.parseMode("3440x1440@99.98Hz"), { width: 3440, height: 1440, refresh: 99.98 })
  assert.deepEqual(Model.parseMode("3440x1440@99.98"), { width: 3440, height: 1440, refresh: 99.98 })
  assert.deepEqual(Model.parseMode("1920x1080"), { width: 1920, height: 1080, refresh: 0 })
  assert.equal(Model.parseMode("garbage"), null)
})

test("formatRefresh trims to at most 2 decimals", () => {
  assert.equal(Model.formatRefresh(60), "60")
  assert.equal(Model.formatRefresh(99.982), "99.98")
  assert.equal(Model.formatRefresh(59.94), "59.94")
})

test("modeString formats width, height and refresh", () => {
  assert.equal(Model.modeString(3440, 1440, 99.982), "3440x1440@99.98")
})

test("resolutionOptions dedupes and sorts by pixel count then width", () => {
  assert.deepEqual(Model.resolutionOptions(["3072x1920@60.00Hz", "3072x1920@120.00Hz"]), [
    { value: "3072x1920", label: "3072 × 1920", width: 3072, height: 1920 }
  ])
  const modes = [
    "1920x1080@60.00Hz", "1920x1080@144.00Hz",
    "3840x2160@60.00Hz",
    "2560x1440@165.00Hz"
  ]
  assert.deepEqual(Model.resolutionOptions(modes).map(o => o.value), ["3840x2160", "2560x1440", "1920x1080"])
})

test("refreshOptions dedupes by formatted value and sorts highest first", () => {
  const options = Model.refreshOptions(["3072x1920@60.00Hz", "3072x1920@120.00Hz"], 3072, 1920)
  assert.deepEqual(options, [
    { value: "120", label: "120 Hz" },
    { value: "60", label: "60 Hz" }
  ])
  assert.deepEqual(Model.refreshOptions(["1920x1080@60.00Hz"], 3072, 1920), [])
})

test("liveSettings reads a hyprctl monitor object", () => {
  assert.deepEqual(Model.liveSettings({ width: 3440, height: 1440, refreshRate: 99.982, scale: 1.25, transform: 1, vrr: true, currentFormat: "XRGB8888", colorManagementPreset: "srgb" }),
    { mode: "3440x1440@99.98", scale: 1.25, transform: 1, vrr: 1, bitdepth: 8, cm: "srgb" })
  assert.deepEqual(Model.liveSettings({ width: 1920, height: 1080, refreshRate: 60, scale: 1, transform: 0, vrr: false }),
    { mode: "1920x1080@60", scale: 1, transform: 0, vrr: 0, bitdepth: 8, cm: "srgb" })
})

test("settingsMatch compares only the fields present in settings", () => {
  const monitor = { width: 3440, height: 1440, refreshRate: 99.98, scale: 1.25, transform: 0, vrr: true }
  assert.equal(Model.settingsMatch(monitor, { mode: "3440x1440@99.95" }), true) // within 0.05
  assert.equal(Model.settingsMatch(monitor, { mode: "3440x1440@99.90" }), false) // 0.08 off
  assert.equal(Model.settingsMatch(monitor, { mode: "1920x1080@99.98" }), false)
  assert.equal(Model.settingsMatch(monitor, { scale: 1.252 }), true)
  assert.equal(Model.settingsMatch(monitor, { scale: 1.3 }), false)
  assert.equal(Model.settingsMatch(monitor, { transform: 0 }), true)
  assert.equal(Model.settingsMatch(monitor, { transform: 1 }), false)
  assert.equal(Model.settingsMatch(monitor, {}), true)
  assert.equal(Model.settingsMatch(monitor, null), true)
})

test("settingsMatch treats vrr 2 (fullscreen-only) as always matching", () => {
  assert.equal(Model.settingsMatch({ vrr: true }, { vrr: 2 }), true)
  assert.equal(Model.settingsMatch({ vrr: false }, { vrr: 2 }), true)
  assert.equal(Model.settingsMatch({ vrr: true }, { vrr: 0 }), false)
  assert.equal(Model.settingsMatch({ vrr: false }, { vrr: 0 }), true)
  assert.equal(Model.settingsMatch({ vrr: true }, { vrr: 1 }), true)
  assert.equal(Model.settingsMatch({ vrr: false }, { vrr: 1 }), false)
})

test("settingsRule emits fields in a fixed order and escapes the output name", () => {
  assert.equal(Model.settingsRule("HDMI-A-1", { vrr: 1, mode: "3440x1440@99.98", transform: 1, scale: 1.25 }),
    'hl.monitor({ output = "HDMI-A-1", mode = "3440x1440@99.98", scale = 1.25, transform = 1, vrr = 1 })')
  assert.equal(Model.settingsRule("DP-1", { bitdepth: 10, cm: "hdr" }),
    'hl.monitor({ output = "DP-1", bitdepth = 10, cm = "hdr" })')
  assert.match(Model.settingsRule('a"b', { mode: "1920x1080@60" }), /output = "a\\"b"/)
  assert.equal(Model.settingsRule("HDMI-A-1", {}), "")
  assert.equal(Model.settingsRule("HDMI-A-1", null), "")
})

test("pendingSettings looks up identical monitors by output name and skips matches", () => {
  const a = dell("DP-1", 0) // scale 1, no serial: keyed by output name
  const b = dell("DP-2", 1920)
  const layout = { order: [], monitors: { "DP-1": { scale: 1.25 }, "DP-2": { scale: 1 } } }
  const pending = Model.pendingSettings([a, b], layout)
  assert.deepEqual(pending, [{ name: "DP-1", settings: { scale: 1.25 } }])
})

test("pendingSettings does not reapply the internal panel scale or vrr", () => {
  const edp = { name: "eDP-1", description: "Chimei Innolux Corporation 0x14E7", width: 1920, height: 1080, scale: 1, transform: 0, refreshRate: 60, vrr: false, disabled: false, mirrorOf: "none" }
  const layout = {
    order: [],
    monitors: {
      [Model.monitorKey(edp)]: { mode: "1920x1080@60", scale: 1.6, transform: 0, vrr: 2 }
    }
  }
  assert.deepEqual(Model.pendingSettings([edp], layout), [])
})

test("pendingSettings ignores disabled monitors and entries with no saved settings", () => {
  const a = { ...dell("DP-1", 0, "S1"), disabled: true }
  const layout = { order: [], monitors: { "Dell Inc. DELL P2419H S1": { scale: 1.25 } } }
  assert.deepEqual(Model.pendingSettings([a], layout), [])
  assert.deepEqual(Model.pendingSettings([dell("DP-1", 0, "S1")], { order: [], monitors: {} }), [])
})

test("physicalReloadLua writes scale/transform for hardware outputs and skips Miracast", () => {
  const lua = Model.physicalReloadLua([laptop, portrait, virt], {
    order: [Model.monitorKey(laptop), Model.monitorKey(portrait)],
    monitors: {
      [Model.monitorKey(portrait)]: { scale: 1.25, transform: 2 }
    }
  })
  assert.match(lua, /output = "eDP-1"/)
  assert.match(lua, /output = "DP-2"/)
  assert.match(lua, /scale = 1\.25/)
  assert.match(lua, /transform = 2/)
  const edpLine = lua.split("\n").find((line) => line.indexOf('output = "eDP-1"') >= 0)
  assert.equal(/scale =/.test(edpLine), false)
  assert.equal(/vrr =/.test(edpLine), false)
  const savedEdp = Model.physicalReloadLua([laptop], {
    order: [Model.monitorKey(laptop)],
    monitors: { [Model.monitorKey(laptop)]: { scale: 1.6, vrr: 2 } }
  })
  const savedLine = savedEdp.split("\n").find((line) => line.indexOf('output = "eDP-1"') >= 0)
  assert.equal(/scale =/.test(savedLine), false)
  assert.equal(/vrr =/.test(savedLine), false)
  assert.equal(/output = "persistent-miracast"/.test(lua), false)
  assert.equal(/output = "HEADLESS/.test(lua), false)
})

test("snapshotPhysicalSettings does not overwrite saved scale/rotation with live", () => {
  const layout = {
    order: [],
    monitors: {
      "gone TV": { scale: 1.6, transform: 1 },
      [Model.monitorKey(portrait)]: { scale: 1.25, transform: 2, vrr: 2 }
    }
  }
  const next = Model.snapshotPhysicalSettings([portrait], layout)
  assert.equal(next.monitors["gone TV"].scale, 1.6)
  assert.equal(next.monitors[Model.monitorKey(portrait)].scale, 1.25)
  assert.equal(next.monitors[Model.monitorKey(portrait)].transform, 2)
  assert.equal(next.monitors[Model.monitorKey(portrait)].vrr, 2)
})

test("settingsToLua joins rules with newlines", () => {
  const pending = [
    { name: "eDP-1", settings: { scale: 2 } },
    { name: "HDMI-A-1", settings: { mode: "3440x1440@99.98" } }
  ]
  assert.equal(Model.settingsToLua(pending),
    'hl.monitor({ output = "eDP-1", scale = 2 })\n' +
    'hl.monitor({ output = "HDMI-A-1", mode = "3440x1440@99.98" })')
})

test("diagonalInches and pixelDensity compute from physical size", () => {
  assert.equal(Model.diagonalInches(797, 333), 34)
  assert.equal(Model.diagonalInches(0, 333), 0)
  assert.equal(Model.diagonalInches(797, -1), 0)
  assert.equal(Model.pixelDensity(3440, 1440, 797, 333), 110)
  assert.equal(Model.pixelDensity(3440, 1440, 0, 0), 0)
})

test("rotationLabel names every transform value", () => {
  assert.equal(Model.rotationLabel(0), "Normal")
  assert.equal(Model.rotationLabel(1), "90°")
  assert.equal(Model.rotationLabel(4), "Flipped")
  assert.equal(Model.rotationLabel(7), "Flipped 270°")
  assert.equal(Model.rotationLabel(99), "Normal")
})

test("tilesFromMonitors sorts by position and exposes keys", () => {
  const tiles = Model.tilesFromMonitors([ultrawide, laptop])
  assert.deepEqual(tiles.map(t => [t.name, t.key, t.w]), [
    ["eDP-1", "Lenovo Group Limited 0x8AB1", 1536],
    ["HDMI-A-1", "AOC U34V5C XYZ1234567890", 3440]
  ])
  assert.equal(tiles[0].internal, true)
  assert.equal(tiles[0].focused, true)
})

test("rejectedFields names the settings the display did not take", () => {
  const monitor = { width: 3440, height: 1440, refreshRate: 99.982, scale: 1, transform: 0, vrr: false, currentFormat: "XRGB8888", colorManagementPreset: "srgb" }
  assert.deepEqual(Model.rejectedFields(monitor, { mode: "3440x1440@99.98", scale: 1 }), [])
  assert.deepEqual(Model.rejectedFields(monitor, { mode: "2560x1080@60", scale: 1.25, vrr: 1 }), ["mode", "scale", "vrr"])
  assert.deepEqual(Model.rejectedFields(monitor, { transform: 0, vrr: 2 }), [])
  assert.deepEqual(Model.rejectedFields(monitor, { bitdepth: 10, cm: "wide" }), ["bitdepth", "cm"])
  assert.deepEqual(Model.rejectedFields(monitor, { bitdepth: 8, cm: "srgb" }), [])
  assert.deepEqual(Model.rejectedFields(monitor, null), [])
})

test("withExternal round-trips and defaults to extend", () => {
  assert.equal(Model.parseLayout('{"order":[]}').withExternal, "extend")
  assert.equal(Model.parseLayout('{"order":[],"withExternal":"bogus"}').withExternal, "extend")
  const layout = Model.parseLayout('{"order":["a"],"withExternal":"external-only"}')
  assert.equal(layout.withExternal, "external-only")
  assert.match(Model.serializeLayout(layout), /"withExternal": "external-only"/)
  assert.doesNotMatch(Model.serializeLayout(Model.withExternalMode(layout, "extend")), /withExternal/)
  assert.equal(Model.withOrder(layout, ["b"]).withExternal, "external-only")
  assert.deepEqual(Model.withOrder(layout, ["b"]).order, ["b", "a"])
  assert.equal(Model.withMonitorSettings(layout, "a", { scale: 2 }).withExternal, "external-only")
})

test("shouldHoldLayout is true during handshake and a live cast", () => {
  assert.equal(Model.shouldHoldLayout({ phase: "connecting" }), true)
  assert.equal(Model.shouldHoldLayout({ phase: "dhcp" }), true)
  assert.equal(Model.shouldHoldLayout({ phase: "rtsp" }), true)
  assert.equal(Model.shouldHoldLayout({ phase: "streaming" }), true)
  assert.equal(Model.shouldHoldLayout({ phase: "idle" }), false)
  assert.equal(Model.shouldHoldLayout({}), false)
  assert.equal(Model.shouldHoldLayout({ phase: "idle" }, true), true)
  assert.equal(Model.shouldHoldLayout({ phase: "streaming" }, true), true)
})

test("Win+P ignores Miracast virtual heads as externals", () => {
  const virt = {
    name: "persistent-miracast",
    disabled: false, mirrorOf: "none",
    width: 1920, height: 1080, scale: 1, x: -12000, y: 0
  }
  assert.equal(Model.externalModeCommand([laptop, virt], "external-only"), null)
  assert.equal(Model.externalModeCommand([laptop, virt], "mirror"), null)
})

test("externalModeCommand acts only with a laptop screen and an external display", () => {
  const internal = { name: "eDP-1", disabled: false, mirrorOf: "none" }
  const external = { name: "HDMI-A-1", disabled: false, mirrorOf: "none" }
  const off = ["omarchy-hyprland-monitor-internal", "off"]
  const mirror = ["omarchy-hyprland-monitor-internal-mirror", "on"]

  assert.deepEqual(Model.externalModeCommand([internal, external], "external-only"), off)
  assert.equal(Model.externalModeCommand([{ ...internal, disabled: true }, external], "external-only"), null)
  assert.deepEqual(Model.externalModeCommand([internal, external], "mirror"), mirror)
  assert.equal(Model.externalModeCommand([internal, { ...external, mirrorOf: "eDP-1" }], "mirror"), null)
  // hyprctl names the mirrored output by id.
  const mirroring = [{ ...internal, id: 0 }, { ...external, mirrorOf: "0" }]
  assert.equal(Model.externalModeCommand(mirroring, "mirror"), null)
  // external-only while mirroring ends the mirror first.
  assert.deepEqual(Model.externalModeCommand(mirroring, "external-only"), ["omarchy-hyprland-monitor-internal-mirror", "off"])
  assert.equal(Model.externalModeCommand([internal, external], "extend"), null)
  // Nothing to do without an external display, or on a desktop.
  assert.equal(Model.externalModeCommand([internal], "external-only"), null)
  const parked = {
    name: "persistent-miracast", disabled: false, width: 1920, height: 1080,
    scale: 1, x: -12000, y: 0, mirrorOf: "none"
  }
  assert.deepEqual(
    Model.externalModeCommand([{ ...internal, disabled: true }, parked], "external-only"),
    ["omarchy-hyprland-monitor-internal", "on"]
  )
  const placed = { ...parked, x: 1536 }
  assert.equal(
    Model.externalModeCommand([{ ...internal, disabled: true }, placed], "external-only"),
    null
  )
  assert.equal(Model.externalModeCommand([internal, { ...external, disabled: true }], "mirror"), null)
  assert.equal(Model.externalModeCommand([external], "external-only"), null)
})

test("computePositions centers a stacked monitor above the one it stands on", () => {
  // Ultrawide (3440x1440) above the laptop (1536x960 logical).
  const stack = { [Model.monitorKey(ultrawide)]: { on: Model.monitorKey(laptop), side: "above" } }
  const positions = Model.computePositions([laptop, ultrawide], [], stack)
  const byName = Object.fromEntries(positions.map(p => [p.name, p]))
  assert.deepEqual([byName["eDP-1"].x, byName["eDP-1"].y], [952, 1440])
  assert.deepEqual([byName["HDMI-A-1"].x, byName["HDMI-A-1"].y], [0, 0])
})

test("computePositions stacks below and ignores stacks on unplugged monitors", () => {
  const stack = { [Model.monitorKey(laptop)]: { on: Model.monitorKey(ultrawide), side: "below" } }
  const below = Object.fromEntries(Model.computePositions([laptop, ultrawide], [], stack).map(p => [p.name, [p.x, p.y]]))
  assert.deepEqual(below, { "HDMI-A-1": [0, 0], "eDP-1": [952, 1440] })
  // The monitor it stood on is gone: back in the row at 0x0.
  const alone = Model.computePositions([laptop], [], stack)
  assert.deepEqual(alone.map(p => [p.name, p.x, p.y]), [["eDP-1", 0, 0]])
})

test("activeStack drops loops", () => {
  const a = { ...laptop }, b = { ...ultrawide }
  const ka = Model.monitorKey(a), kb = Model.monitorKey(b)
  const loop = { [ka]: { on: kb, side: "above" }, [kb]: { on: ka, side: "below" } }
  assert.deepEqual(Model.activeStack([a, b], loop), {})
})

test("withStacked piles monitors on one side and refuses loops", () => {
  let layout = { order: ["A", "B", "C"], monitors: {}, stack: {} }
  layout = Model.withStacked(layout, "B", "A", "above")
  layout = Model.withStacked(layout, "C", "A", "above")
  assert.deepEqual(layout.stack, { B: { on: "A", side: "above" }, C: { on: "B", side: "above" } })
  const refused = Model.withStacked(layout, "A", "C", "below")
  assert.deepEqual(refused.stack, layout.stack)
})

test("withRowPosition unstacks into the row at an index", () => {
  const layout = { order: ["A", "C"], monitors: {}, stack: { B: { on: "A", side: "above" } } }
  const moved = Model.withRowPosition(layout, "B", ["A", "C"], 1)
  assert.deepEqual(moved.order, ["A", "B", "C"])
  assert.deepEqual(moved.stack, {})
})

test("cleanStack keeps only well-formed entries", () => {
  assert.deepEqual(Model.cleanStack({ a: { on: "b", side: "above" }, c: { on: "c", side: "above" },
    d: { on: "b", side: "left" }, e: "x" }), { a: { on: "b", side: "above" } })
})

test("dropTarget does not stack onto Miracast; vertical drop uses the laptop", () => {
  const tiles = [
    { key: "Chimei", left: 0, top: 40, width: 40, height: 30, stacked: false, internal: true },
    { key: "persistent-miracast", left: 40, top: 40, width: 40, height: 30, stacked: false, virtual: true },
    { key: "BOE", left: 80, top: 40, width: 40, height: 30, stacked: false }
  ]
  // USB-C dragged up over the Miracast column (between laptop and USB-C).
  assert.deepEqual(Model.dropTarget(tiles, 2, -40, -40), { side: "above", on: "Chimei" })
  // USB-C dragged up in place (same column).
  assert.deepEqual(Model.dropTarget(tiles, 2, 0, -40), { side: "above", on: "Chimei" })
  assert.deepEqual(Model.dropTarget(tiles, 2, 0, 40), { side: "below", on: "Chimei" })
})

test("dropTarget stacks above or below, otherwise picks a row index", () => {
  const tiles = [
    { key: "L", left: 0, top: 40, width: 40, height: 30, stacked: false },
    { key: "W", left: 40, top: 30, width: 90, height: 40, stacked: false }
  ]
  // Laptop dragged up over the ultrawide's top edge.
  assert.deepEqual(Model.dropTarget(tiles, 0, 70, -55), { side: "above", on: "W" })
  assert.deepEqual(Model.dropTarget(tiles, 0, 70, 50), { side: "below", on: "W" })
  // Over the ultrawide's bottom or top share, which fills the preview's height.
  assert.deepEqual(Model.dropTarget(tiles, 0, 70, 20), { side: "below", on: "W" })
  assert.deepEqual(Model.dropTarget(tiles, 0, 70, -20), { side: "above", on: "W" })
  // Dragged sideways past the ultrawide's center: row index 1.
  assert.deepEqual(Model.dropTarget(tiles, 0, 80, 0), { side: "row", index: 1 })
  assert.deepEqual(Model.dropTarget(tiles, 0, 5, 0), { side: "row", index: 0 })
  // A sideways drag drifting a little up stays in the row.
  assert.deepEqual(Model.dropTarget(tiles, 0, 80, -5), { side: "row", index: 1 })
})

test("positionsToLua stages stacked monitors at their target height", () => {
  const lines = Model.positionsToLua([{ name: "a", x: 0, y: 0 }, { name: "b", x: 0, y: 900 }], 5000).split("\n")
  assert.equal(lines[1], 'hl.monitor({ output = "b", position = "5000x900" })')
})

test("withDisplayEnabled switches one DISPLAYS row without touching the input", () => {
  const rows = [{ name: "eDP-1", enabled: true }, { name: "DP-1", enabled: true }]
  const off = Model.withDisplayEnabled(rows, "DP-1", false)
  assert.deepEqual(off.displays, [{ name: "eDP-1", enabled: true }, { name: "DP-1", enabled: false }])
  assert.equal(off.enabledDisplayCount, 1)
  assert.equal(rows[1].enabled, true)
  assert.equal(off.displays[0], rows[0])
  const on = Model.withDisplayEnabled(off.displays, "DP-1", true)
  assert.equal(on.enabledDisplayCount, 2)
  assert.deepEqual(Model.withDisplayEnabled(null, "DP-1", true), { displays: [], enabledDisplayCount: 0 })
})

function _noOverlap(positions, w, h) {
  for (let i = 0; i < positions.length; i++) {
    for (let j = i + 1; j < positions.length; j++) {
      const a = positions[i], b = positions[j]
      const hit = a.x < b.x + w && b.x < a.x + w && a.y < b.y + h && b.y < a.y + h
      assert.equal(hit, false, `${a.name}@${a.x},${a.y} vs ${b.name}@${b.x},${b.y}`)
    }
  }
}

test("USB-C stacked above eDP keeps Miracast in the row without overlap", () => {
  const edp = { name: "eDP-1", description: "Chimei", width: 1920, height: 1080, scale: 1, transform: 0, x: 0, y: 0, disabled: false, mirrorOf: "none" }
  const usb = { name: "DP-1", description: "BOE Display L56051794302", width: 1920, height: 1080, scale: 1, transform: 0, x: 1920, y: 0, disabled: false, mirrorOf: "none" }
  const tv = { name: "persistent-miracast", width: 1920, height: 1080, scale: 1, transform: 0, x: 3840, y: 0, miracast: true }
  const kedp = Model.monitorKey(edp)
  const kusb = Model.monitorKey(usb)
  const stack = { [kusb]: { on: kedp, side: "above" } }
  const order = [kedp, "persistent-miracast"]
  const positions = Model.computePositions([edp, usb, tv], order, stack, {})
  const by = Object.fromEntries(positions.map(p => [p.name, p]))
  assert.equal(by["DP-1"].y, 0)
  assert.equal(by["eDP-1"].y, 1080)
  assert.equal(by["persistent-miracast"].y, 1080)
  _noOverlap(positions, 1920, 1080)
  const xy = Model.packedVirtualXY([edp, usb, tv], { order, stack, monitors: {} })
  assert.deepEqual(xy, { x: by["persistent-miracast"].x, y: by["persistent-miracast"].y })
})

test("Miracast stacked above eDP packs at y=0 without overlapping USB-C", () => {
  const edp = { name: "eDP-1", description: "Chimei", width: 1920, height: 1080, scale: 1, transform: 0, x: 0, y: 0, disabled: false, mirrorOf: "none" }
  const usb = { name: "DP-1", description: "BOE Display L56051794302", width: 1920, height: 1080, scale: 1, transform: 0, x: 1920, y: 0, disabled: false, mirrorOf: "none" }
  const tv = { name: "persistent-miracast", width: 1920, height: 1080, scale: 1, transform: 0, x: 0, y: 0, miracast: true }
  const kedp = Model.monitorKey(edp)
  const kusb = Model.monitorKey(usb)
  const layout = {
    order: [kedp, kusb],
    stack: { "persistent-miracast": { on: kedp, side: "above" } },
    monitors: {}
  }
  const positions = Model.computePositions([edp, usb, tv], layout.order, layout.stack, {})
  const by = Object.fromEntries(positions.map(p => [p.name, p]))
  assert.equal(by["persistent-miracast"].y, 0)
  assert.equal(by["eDP-1"].y, 1080)
  _noOverlap(positions, 1920, 1080)
  const xy = Model.packedVirtualXY([edp, usb, tv], layout)
  assert.equal(xy.y, 0)
})

test("applyVirtualDrop stacks Miracast above a physical tile", () => {
  const layout = { order: ["eDP-1", "persistent-miracast"], monitors: {}, stack: {} }
  const stacked = Model.applyVirtualDrop(layout, "persistent-miracast", { side: "above", on: "eDP-1" }, ["eDP-1"])
  assert.deepEqual(stacked.stack["persistent-miracast"], { on: "eDP-1", side: "above" })
  const rowed = Model.applyVirtualDrop(stacked, "persistent-miracast", { side: "row", index: 1 }, ["eDP-1"])
  assert.equal(rowed.stack["persistent-miracast"], undefined)
  assert.deepEqual(rowed.order, ["eDP-1", "persistent-miracast"])
})

test("Miracast above Built-In unstacks USB-C from that side instead of piling", () => {
  const kedp = "Chimei Innolux Corporation 0x14E7"
  const kusb = "BOE Display L56051794302"
  const layout = {
    order: [kedp, "persistent-miracast", kusb],
    monitors: {},
    stack: { [kusb]: { on: kedp, side: "above" } }
  }
  const next = Model.applyVirtualDrop(
    layout, "persistent-miracast", { side: "above", on: kedp }, [kedp, kusb]
  )
  assert.deepEqual(next.stack["persistent-miracast"], { on: kedp, side: "above" })
  assert.equal(next.stack[kusb], undefined)
})

test("dropTarget for the wifi tile stacks on the laptop, not USB-C above it", () => {
  const tiles = [
    { key: "Chimei", left: 10, top: 50, width: 40, height: 30, stacked: false, internal: true },
    { key: "BOE", left: 10, top: 10, width: 40, height: 30, stacked: true, internal: false },
    { key: "persistent-miracast", left: 55, top: 50, width: 40, height: 30, stacked: false, virtual: true }
  ]
  assert.deepEqual(Model.dropTarget(tiles, 2, -40, -40), { side: "above", on: "Chimei" })
})

test("dropTarget left/right of the laptop stays a row insert when the drag is mainly sideways", () => {
  const tiles = [
    { key: "Chimei", left: 10, top: 50, width: 40, height: 30, stacked: false, internal: true },
    { key: "BOE", left: 10, top: 10, width: 40, height: 30, stacked: true, internal: false },
    { key: "persistent-miracast", left: 55, top: 50, width: 40, height: 30, stacked: false, virtual: true }
  ]
  // Wifi dragged left of the group with a little upward slip: row, not above.
  assert.deepEqual(Model.dropTarget(tiles, 2, -80, -20), { side: "row", index: 0 })
  // USB-C stacked above, dragged left of the laptop: unstack into the row.
  assert.deepEqual(Model.dropTarget(tiles, 1, -40, -10), { side: "row", index: 0 })
  // USB-C stacked above, dragged right over Miracast with a little slip: right of laptop.
  assert.deepEqual(Model.dropTarget(tiles, 1, 40, -10), { side: "row", index: 1 })
  // Equal up-and-right over the Miracast column still stacks on the laptop.
  assert.deepEqual(Model.dropTarget(tiles, 1, 40, -40), { side: "above", on: "Chimei" })
})

test("layoutWithExtendPosition above stacks on the laptop", () => {
  const edp = { name: "eDP-1", description: "Chimei", width: 1920, height: 1080, scale: 1, transform: 0, x: 0, y: 0, disabled: false, mirrorOf: "none" }
  const tv = { name: "persistent-miracast", width: 1920, height: 1080, scale: 1, transform: 0, x: 1920, y: 0, miracast: true }
  const kedp = Model.monitorKey(edp)
  const layout = { order: [kedp, "persistent-miracast"], monitors: {}, stack: {} }
  const above = Model.layoutWithExtendPosition(layout, [edp, tv], "above")
  assert.deepEqual(above.stack["persistent-miracast"], { on: kedp, side: "above" })
  const left = Model.layoutWithExtendPosition(layout, [edp, tv], "left")
  assert.equal(left.order[0], "persistent-miracast")
})

test("mergeKnownMonitors adds a remembered unplugged display and not a second Miracast", () => {
  const edp = { name: "eDP-1", description: "Chimei Innolux Corporation 0x14E7", width: 1920, height: 1080, scale: 1, transform: 0, x: 0, y: 0, focused: true, disabled: false, mirrorOf: "none" }
  const parked = { name: "persistent-miracast", width: 1920, height: 1080, scale: 1, transform: 0, x: -12000, y: 0, disabled: false, mirrorOf: "none" }
  const layout = {
    order: ["Chimei Innolux Corporation 0x14E7", "BOE Display L56051794302", "persistent-miracast"],
    monitors: {
      "Chimei Innolux Corporation 0x14E7": { mode: "1920x1080@60", scale: 1 },
      "BOE Display L56051794302": { mode: "1920x1080@60", scale: 1.5, transform: 2 }
    }
  }
  const merged = Model.mergeKnownMonitors([edp, parked], layout)
  const stubs = merged.filter(function(m) { return m.connected === false })
  assert.equal(stubs.length, 1)
  assert.equal(stubs[0].description, "BOE Display L56051794302")
  assert.equal(stubs[0].width, 1920)
  assert.equal(stubs[0].height, 1080)
  assert.equal(Model.isArrangeable(stubs[0]), false)
  assert.equal(Model.isPreviewable(stubs[0]), false)
  const virt = merged.filter(function(m) { return m.name === "persistent-miracast" })
  assert.equal(virt.length, 1)
  const lua = Model.physicalReloadLua(merged, layout)
  assert.equal(lua.indexOf("BOE Display") < 0, true)
  const tiles = Model.tilesFromMonitors(merged, {}, layout.monitors, layout.order)
  assert.equal(tiles.some(function(t) { return t.key === "BOE Display L56051794302" }), false)
  const rows = Model.displayRows(merged)
  assert.equal(rows.displays.some(function(d) { return d.connected === false }), false)
})

test("mergeKnownMonitors does not duplicate a live USB-C panel", () => {
  const edp = { name: "eDP-1", description: "Chimei", width: 1920, height: 1080, scale: 1, transform: 0, x: 0, y: 0, disabled: false, mirrorOf: "none" }
  const boe = { name: "DP-1", description: "BOE Display L56051794302", width: 1920, height: 1080, scale: 1, transform: 2, x: 1920, y: 0, disabled: false, mirrorOf: "none" }
  const layout = { order: ["Chimei", "BOE Display L56051794302"], monitors: { "BOE Display L56051794302": { mode: "1920x1080@60" } } }
  const merged = Model.mergeKnownMonitors([edp, boe], layout)
  assert.equal(merged.filter(function(m) { return m.connected === false }).length, 0)
  assert.equal(merged.filter(function(m) { return String(m.description).indexOf("BOE") >= 0 }).length, 1)
})

test("disabled Miracast head is disabled; a parked head stays disconnected", () => {
  const off = { name: "persistent-miracast", width: 1920, height: 1080, scale: 1, transform: 0, x: 1920, y: 0, disabled: true, connected: true, focused: false, mirrorOf: "none" }
  const parked = { name: "persistent-miracast", width: 1920, height: 1080, scale: 1, transform: 0, x: -12000, y: 0, disabled: false, dpmsStatus: true, connected: true, focused: false, mirrorOf: "none" }
  const offTiles = Model.tilesFromMonitors([off], {}, {}, [])
  assert.equal(offTiles[0].enabled, false)
  assert.match(offTiles[0].port, /disabled/)
  const parkedTiles = Model.tilesFromMonitors([parked], {}, {}, [])
  assert.equal(parkedTiles.length, 0)
})

test("connected but disabled head stays previewable", () => {
  const off = { name: "DP-1", description: "BOE Display L56051794302", width: 1920, height: 1080, scale: 1, transform: 0, x: 1920, y: 0, disabled: true, connected: true, focused: false, mirrorOf: "none" }
  assert.equal(Model.isPresenting(off), false)
  assert.equal(Model.isPreviewable(off), true)
  assert.equal(Model.isArrangeable(off), false)
  const tiles = Model.tilesFromMonitors([off], {}, {}, [])
  assert.match(tiles[0].port, /disabled/)
})

const touchProc = [
  'N: Name="G2Touch Multi-Touch by G2TSP"',
  "H: Handlers=event18",
  "",
  'N: Name="DELL0A20:00 0488:101A Touchpad"',
  "H: Handlers=event8",
  ""
].join("\n")
const touchUdev = {
  event18: [
    "E:ID_INPUT_TOUCHSCREEN=1",
    "E:ID_INTEGRATION=external",
    "E:ID_INPUT_WIDTH_MM=320",
    "E:ID_INPUT_HEIGHT_MM=180"
  ].join("\n"),
  event8: "E:ID_INPUT_TOUCHPAD=1\nE:ID_INTEGRATION=internal\n"
}
const touchMonitors = [
  { name: "eDP-1", physicalWidth: 310, physicalHeight: 170, transform: 0 },
  { name: "persistent-miracast", physicalWidth: 0, physicalHeight: 0, transform: 0 },
  { name: "DP-1", physicalWidth: 340, physicalHeight: 190, transform: 2 }
]

test("touchscreensFrom keeps the external digitizer and drops the touchpad", () => {
  const screens = Model.touchscreensFrom(touchProc, touchUdev)
  assert.equal(screens.length, 1)
  assert.equal(screens[0].name, "g2touch-multi-touch-by-g2tsp")
  assert.equal(screens[0].integration, "external")
  assert.equal(screens[0].widthMm, 320)
  assert.equal(screens[0].heightMm, 180)
})

test("an external touchscreen binds to the only external panel, with its transform", () => {
  const screens = Model.touchscreensFrom(touchProc, touchUdev)
  const plan = Model.touchBindPlan(screens, touchMonitors)
  assert.equal(plan.retry, false)
  assert.equal(plan.bindings.length, 1)
  assert.equal(plan.bindings[0].output, "DP-1")
  assert.equal(plan.bindings[0].transform, 2)
  assert.match(plan.lua, /^return \(function\(\)/)
  assert.match(plan.lua, /output = "DP-1"/)
  assert.match(plan.lua, /transform = 2/)
  assert.equal(plan.lua.indexOf("eDP-1") >= 0, false)
  assert.equal(plan.lua.indexOf("persistent-miracast") >= 0, false)
})

test("several external panels use HID size against EDID size", () => {
  const screens = Model.touchscreensFrom(touchProc, touchUdev)
  const monitors = touchMonitors.concat([
    { name: "HDMI-A-1", physicalWidth: 800, physicalHeight: 450, transform: 0 }
  ])
  const plan = Model.touchBindPlan(screens, monitors)
  assert.equal(plan.bindings[0].output, "DP-1")
})

test("two similar panels are left unbound", () => {
  const screens = Model.touchscreensFrom(touchProc, touchUdev)
  const monitors = [
    { name: "DP-1", physicalWidth: 340, physicalHeight: 190, transform: 0 },
    { name: "DP-2", physicalWidth: 345, physicalHeight: 194, transform: 0 }
  ]
  const plan = Model.touchBindPlan(screens, monitors)
  assert.equal(plan.bindings.length, 0)
  assert.equal(plan.lua, "")
})

test("an internal touchscreen binds to the laptop panel", () => {
  const screens = [{ name: "internal-touch", integration: "internal", widthMm: 310, heightMm: 170 }]
  const plan = Model.touchBindPlan(screens, touchMonitors)
  assert.equal(plan.bindings[0].output, "eDP-1")
})

test("a wired panel with no digitizer yet asks for one retry", () => {
  const plan = Model.touchBindPlan([], touchMonitors)
  assert.equal(plan.retry, true)
  assert.equal(plan.lua, "")
})

test("a headless output is not a touch target even with a fake size", () => {
  const screens = Model.touchscreensFrom(touchProc, touchUdev)
  const plan = Model.touchBindPlan(screens, [
    { name: "eDP-1", physicalWidth: 310, physicalHeight: 170, transform: 0 },
    { name: "persistent-miracast", physicalWidth: 340, physicalHeight: 190, transform: 0 }
  ])
  assert.equal(plan.bindings.length, 0)
  assert.equal(plan.retry, false)
})
