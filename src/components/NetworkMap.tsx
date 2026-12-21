import { useLayoutEffect, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import type { Edge, Mode, Network, Person } from '../types'
import './map.css'

export interface MapControls {
  snapshot(): void
  fit(): void
  zoom(factor: number): void
}

interface Props {
  network: Network
  mode: Mode
  ids: number[]
  edges: Edge[]
  selected: number | null
  highlight: number | null
  path: number[]
  is3D: boolean
  edgeOpacity?: number
  nodeScale?: number
  showLabels: boolean
  showEdges: boolean
  spinning: boolean
  sizeBy: 'messages' | 'rank' | 'bridge' | 'uniform'
  onSelect(id: number | null): void
  onGroup(id: number): void
  onCompany?(name: string): void
  controls: RefObject<MapControls | null>
}

type Dot = {
  id: number
  xyz: THREE.Vector3
  screen: THREE.Vector3
  color: string
  rgb: number[]
  radius: number
  alpha: number
  active: boolean
  importance: number
}
type Link = { a: Dot; b: Dot; weight: number; alpha: number; active: boolean }
type Caption = { button: HTMLButtonElement; members: Dot[]; width: number }
type Box = { x: number; y: number; w: number; h: number }
type XY = { x: number; y: number }

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
const intersects = (a: Box, b: Box) =>
  a.x < b.x + b.w + 5 && a.x + a.w + 5 > b.x && a.y < b.y + b.h + 5 && a.y + a.h + 5 > b.y
const rgb = (color: string) => new THREE.Color(color).convertLinearToSRGB().toArray()
const linkId = (a: number, b: number) => Math.min(a, b) * 65536 + Math.max(a, b)
const white = [0.91, 0.98, 1]
const sameIds = (a: number[], b: number[]) =>
  a === b || (a.length === b.length && a.every((id, i) => id === b[i]))
// Only changes to rendered endpoints or weights invalidate the edge buffers.
const sameEdges = (a: Edge[], b: Edge[]) =>
  a === b ||
  (a.length === b.length &&
    a.every((e, i) => e === b[i] || (e[0] === b[i][0] && e[1] === b[i][1] && e[2] === b[i][2])))
const scaleRadius = (zoom: number) => clamp(Math.pow(zoom, 0.37), 0.68, 2.75)
const apparentRadius = (d: Dot, size: number) =>
  d.radius * size * (1 + clamp(d.screen.z / 1300, -0.24, 0.24))

// Colors are stored as display-space RGB for parity with the canvas renderer.
function material(points: boolean) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: { pixels: { value: 1 } },
    vertexShader: `
      attribute vec4 tint;
      varying vec4 vTint;
      ${points ? 'attribute vec2 style; varying float focused; uniform float pixels;' : ''}
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * p;
        vTint = tint;
        ${
          points
            ? `
          focused = style.y;
          gl_PointSize = max(2., pixels * style.x * 8. * (1. + clamp(p.z / 1300., -.24, .24)));
        `
            : ''
        }
      }`,
    fragmentShader: points
      ? `
      varying vec4 vTint;
      varying float focused;
      void main() {
        float r = 8. * length(gl_PointCoord - .5);
        float aa = clamp(fwidth(r), .03, .7);
        float body = 1. - smoothstep(.86-aa, .94+aa, r);
        float aura = exp(-r*r*.30) * .40;
        float ring = focused * (1.-smoothstep(.06, .10+aa, abs(r-1.54)));
        vec3 c = mix(vTint.rgb, vec3(1.), ring*.87 + body*(.43+.22*focused));
        gl_FragColor = vec4(c, vTint.a * max(max(body, aura), ring));
      }`
      : `
      varying vec4 vTint;
      void main() { gl_FragColor = vTint; }`,
  })
}

// The two backends share the exact same coordinate transform, picking and label placement.
function createPainter(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true })
  if (!gl) {
    const ctx = canvas.getContext('2d')!
    return {
      resize(w: number, h: number, dpr: number) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      },
      draw(dots: Dot[], links: Link[], _matrix: THREE.Matrix4, size: number, showEdges: boolean) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        if (showEdges)
          for (const e of links) {
            const a = e.a.screen,
              b = e.b.screen
            ctx.globalAlpha = e.alpha
            if (links.length > 6000 || e.active || e.a.color === e.b.color) {
              ctx.strokeStyle = e.active ? '#d8f6ff' : e.a.color
            } else {
              const gradient = ctx.createLinearGradient(a.x, a.y, b.x, b.y)
              gradient.addColorStop(0, e.a.color)
              gradient.addColorStop(1, e.b.color)
              ctx.strokeStyle = gradient
            }
            ctx.lineWidth = e.active ? 1.55 : 0.85
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
          }
        const w = canvas.clientWidth,
          h = canvas.clientHeight
        for (const dot of dots) {
          const { x, y } = dot.screen,
            r = apparentRadius(dot, size)
          if (x < -4 * r || y < -4 * r || x > w + 4 * r || y > h + 4 * r) continue
          ctx.globalAlpha = dot.alpha
          if (dots.length > 2500 && !dot.active) {
            ctx.fillStyle = dot.color
            ctx.beginPath()
            ctx.arc(x, y, r, 0, 2 * Math.PI)
            ctx.fill()
            continue
          }
          const halo = ctx.createRadialGradient(x, y, 0, x, y, 4 * r)
          halo.addColorStop(0, '#ffffff')
          halo.addColorStop(0.17, dot.color)
          halo.addColorStop(0.25, dot.color)
          halo.addColorStop(0.28, dot.color + '52')
          halo.addColorStop(1, dot.color + '00')
          ctx.fillStyle = halo
          ctx.fillRect(x - 4 * r, y - 4 * r, r * 8, r * 8)
          if (dot.active) {
            ctx.beginPath()
            ctx.arc(x, y, 1.54 * r, 0, 2 * Math.PI)
            ctx.strokeStyle = '#f4fcff'
            ctx.lineWidth = 1.25
            ctx.stroke()
          }
        }
      },
      dispose() {},
    }
  }
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  renderer.setClearColor(0, 0)
  const camera = new THREE.OrthographicCamera(0, 1, 0, 1, -1e7, 1e7)
  const scene = new THREE.Scene()
  const points = new THREE.Points(new THREE.BufferGeometry(), material(true))
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), material(false))
  for (const mark of [lines, points]) {
    mark.frustumCulled = false
    mark.matrixAutoUpdate = false
    scene.add(mark)
  }
  points.renderOrder = 1
  let ratio = 1,
    oldDots: Dot[] | undefined
  function buffers(obj: typeof lines | typeof points, n: number) {
    // Keep the GPU allocation across successive timeline frames.
    const capacity = obj.geometry.getAttribute('position')?.count ?? 0
    if (capacity && capacity >= n) {
      obj.geometry.setDrawRange(0, n)
      return
    }
    obj.geometry.dispose()
    obj.geometry = new THREE.BufferGeometry()
    obj.geometry.setDrawRange(0, n)
    n = Math.max(32, 2 ** Math.ceil(Math.log2(n || 1)))
    obj.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    obj.geometry.setAttribute(
      'tint',
      new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage),
    )
    if (obj === points)
      obj.geometry.setAttribute('style', new THREE.BufferAttribute(new Float32Array(n * 2), 2))
  }
  return {
    resize(w: number, h: number, dpr: number) {
      ratio = dpr
      renderer.setPixelRatio(dpr)
      renderer.setSize(w, h, false)
      camera.right = w
      camera.bottom = h
      camera.updateProjectionMatrix()
    },
    draw(
      dots: Dot[],
      links: Link[],
      matrix: THREE.Matrix4,
      size: number,
      showEdges: boolean,
      changed: boolean,
    ) {
      if (dots !== oldDots) {
        oldDots = dots
        buffers(points, dots.length)
        buffers(lines, links.length * 2)
        const p = points.geometry.getAttribute('position'),
          l = lines.geometry.getAttribute('position')
        dots.forEach((d, i) => p.setXYZ(i, d.xyz.x, d.xyz.y, d.xyz.z))
        links.forEach(({ a, b }, i) => {
          l.setXYZ(i * 2, a.xyz.x, a.xyz.y, a.xyz.z)
          l.setXYZ(i * 2 + 1, b.xyz.x, b.xyz.y, b.xyz.z)
        })
        p.needsUpdate = l.needsUpdate = true
        changed = true
      }
      if (changed) {
        const p = points.geometry.getAttribute('tint'),
          s = points.geometry.getAttribute('style')
        const l = lines.geometry.getAttribute('tint')
        dots.forEach((d, i) => {
          p.setXYZW(i, d.rgb[0], d.rgb[1], d.rgb[2], d.alpha)
          s.setXY(i, d.radius, d.active ? 1 : 0)
        })
        links.forEach((e, i) => {
          const a = e.active ? white : e.a.rgb,
            b = e.active ? white : e.b.rgb
          const alpha = Math.min(0.95, e.alpha * Math.sqrt(ratio))
          l.setXYZW(2 * i, a[0], a[1], a[2], alpha)
          l.setXYZW(2 * i + 1, b[0], b[1], b[2], alpha)
        })
        p.needsUpdate = s.needsUpdate = l.needsUpdate = true
      }
      lines.visible = showEdges
      points.material.uniforms.pixels.value = size * ratio
      for (const mark of [lines, points]) {
        mark.matrix.copy(matrix)
        mark.matrixWorldNeedsUpdate = true
      }
      renderer.render(scene, camera)
    },
    dispose() {
      for (const obj of [lines, points]) {
        obj.geometry.dispose()
        obj.material.dispose()
      }
      renderer.dispose()
    },
  }
}

function createMap(host: HTMLDivElement, initial: Props) {
  const canvas = document.createElement('canvas')
  canvas.tabIndex = 0
  canvas.setAttribute(
    'aria-label',
    'Network map. Arrow keys pan, plus and minus zoom, Home fits, Escape clears the selection.',
  )
  const tip = document.createElement('div'),
    detail = document.createElement('small'),
    name = document.createElement('span')
  tip.className = 'map-tip'
  tip.hidden = true
  tip.append(name, detail)
  host.append(canvas, tip)
  const painter = createPainter(canvas)
  const matrix = new THREE.Matrix4(),
    pivot = new THREE.Vector3(),
    rotation = new THREE.Euler()
  let p = initial,
    dots: Dot[] = [],
    links: Link[] = [],
    captions: Caption[] = []
  const index = new Map<number, Dot>()
  let width = 1,
    height = 1,
    yaw = 0,
    pitch = 0,
    base = 1,
    zoom = 1,
    panX = 0,
    panY = 0
  let dirty = true,
    frame = 0,
    last = 0,
    hover: number | null = null,
    tipId: number | null = null
  let tipWidth = 0,
    tipHeight = 0
  const touches = new Map<number, XY>()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let targetZoom = 1
  let readingCaption = false

  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function fit() {
    yaw = p.is3D ? -0.16 : 0
    pitch = p.is3D ? 0.08 : 0
    panX = panY = 0
    targetZoom = zoom = 1
    const box = new THREE.Box3()
    const orientation = new THREE.Quaternion().setFromEuler(rotation.set(pitch, yaw, 0))
    const v = new THREE.Vector3()
    for (const d of dots) box.expandByPoint(v.copy(d.xyz).applyQuaternion(orientation))
    box.getCenter(pivot).applyQuaternion(orientation.invert())
    const range = box.getSize(new THREE.Vector3())
    base = Math.min(
      Math.max(50, width - 105) / Math.max(range.x, 100),
      Math.max(50, height - 110) / Math.max(range.y, 100),
      3,
    )
    schedule()
  }

  function build() {
    cachedTransform.identity()
    index.clear()
    const { network, ids, mode } = p,
      owner = network.nodes.length
    const groups = new Map<string | number, Dot[]>()
    const byCompany = mode === 'companies'
    const colors = new Map<string, number[]>()
    function add(id: number, xyz: THREE.Vector3, color: string) {
      if (!colors.has(color)) colors.set(color, rgb(color))
      const dot = {
        id,
        xyz,
        screen: new THREE.Vector3(),
        color,
        rgb: colors.get(color)!,
        importance: 0,
        radius: 2,
        alpha: 1,
        active: false,
      }
      index.set(id, dot)
      return dot
    }
    for (const id of ids) {
      const pos = network.layout[mode][id],
        member = network.nodes[id]
      if (!pos || !member) continue
      const dot = add(
        id,
        new THREE.Vector3(pos[0], pos[1], p.is3D ? pos[2] : 0),
        network.groups[member.c]?.color ?? '#89a2b8',
      )
      const k = byCompany ? member.company.trim().toLowerCase() : member.c
      if (k === '') continue
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k)!.push(dot)
    }
    if (mode === 'messages' && index.size) add(owner, new THREE.Vector3(), '#f4fbff')
    dots = Array.from(index.values())
    links = []
    for (const [u, v, weight] of p.edges) {
      const a = index.get(u),
        b = index.get(v)
      if (a && b) links.push({ a, b, weight, alpha: 0, active: false })
    }
    captions.forEach((c) => c.button.remove())
    captions = []
    readingCaption = false
    const sorted = [...groups.values()].sort((a, b) => b.length - a.length).slice(0, 55)
    for (const members of sorted) {
      const first = network.nodes[members[0].id],
        group = network.groups[first.c]
      const title = byCompany ? first.company.trim() : group?.name
      if (!title || (!byCompany && (title === 'Isolates' || title === 'Smaller groups'))) continue
      if (byCompany && members.length === 1 && groups.size > 20) continue
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'map-caption'
      button.textContent = title
      button.title = title + ' · ' + members.length.toLocaleString() + ' visible'
      button.style.setProperty('--tint', members[0].color)
      button.onpointerenter = button.onfocus = () => {
        readingCaption = true
      }
      button.onpointerleave = button.onblur = () => {
        readingCaption = false
        schedule()
      }
      button.onclick = () => {
        if (!byCompany) p.onGroup(first.c)
        else if (p.onCompany) p.onCompany(title)
        else p.onSelect(first.id)
      }
      host.append(button)
      captions.push({ button, members, width: 0 })
    }
    for (const c of captions) c.width = c.button.offsetWidth
    hover = tipId = null
    tip.hidden = true
    canvas.style.cursor = 'grab'
    dirty = true
  }

  function emphasize() {
    const selected = p.highlight ?? hover ?? p.selected,
      path = new Set(p.path)
    const activePath = new Set(p.path.slice(1).map((id, i) => linkId(id, p.path[i])))
    const neighbors = new Set<number>(),
      owner = p.network.nodes.length
    const hasFocus = (selected !== null && index.has(selected)) || path.size > 0
    const fade = Math.min(1, Math.sqrt(9000 / Math.max(1, links.length)))
    for (const e of links) {
      const a = e.a.id,
        b = e.b.id
      e.active =
        (activePath.size > 0 && activePath.has(linkId(a, b))) || a === selected || b === selected
      if (e.active) {
        neighbors.add(a)
        neighbors.add(b)
      }
      e.alpha = e.active
        ? 0.81
        : hasFocus
          ? 0.031
          : (0.12 + 0.09 * clamp(e.weight, 0, 1)) * (p.mode === 'messages' ? 0.68 : 1)
      e.alpha = Math.min(1, ((e.alpha * (p.edgeOpacity ?? 0.55)) / 0.55) * (e.active ? 1 : fade))
    }
    const importance = (n: Person) =>
      p.sizeBy === 'uniform'
        ? 0.21
        : p.sizeBy === 'rank'
          ? (n.rank / 100) ** 3
          : p.sizeBy === 'bridge'
            ? n.bridge
            : Math.min(1, Math.log1p(n.sent + n.received) / 5)
    for (const d of dots) {
      const self = d.id === owner
      d.active = d.id === selected || d.id === p.selected || path.has(d.id)
      d.importance = self ? 1 : importance(p.network.nodes[d.id])
      d.radius =
        (p.nodeScale ?? 1) *
        (self
          ? 7.5
          : d.active
            ? 5.6
            : (1.85 + 4 * d.importance) *
              Math.max(0.42, Math.min(1, Math.sqrt(1250 / dots.length))))
      d.alpha = d.active || self ? 1 : neighbors.has(d.id) ? 0.97 : hasFocus ? 0.28 : 0.9
    }
    tipId = selected !== null && index.has(selected) ? selected : null
    tip.hidden = tipId === null
    if (tipId !== null) {
      const n = p.network.nodes[tipId]
      name.textContent = n ? n.name || 'Name unavailable' : 'You'
      detail.textContent = n ? [n.role, n.company].filter(Boolean).join(' · ') : ''
      detail.hidden = !detail.textContent
      tip.style.setProperty('--tint', index.get(tipId)!.color)
      tipWidth = tip.offsetWidth
      tipHeight = tip.offsetHeight
    }
  }

  function placeLabels() {
    const busy: Box[] = []
    if (tipId !== null) {
      const { x, y } = index.get(tipId)!.screen
      tip.style.visibility = x < 0 || x > width || y < 0 || y > height ? 'hidden' : 'visible'
      const tx = clamp(x - tipWidth / 2, 6, width - tipWidth - 6)
      const ty = y > tipHeight + 49 ? y - tipHeight - 14 : y + 14
      tip.style.transform = 'translate(' + Math.round(tx) + 'px,' + Math.round(ty) + 'px)'
      busy.push({ x: tx, y: ty, w: tipWidth, h: tipHeight }, { x: x - 10, y: y - 10, w: 20, h: 20 })
    }
    const limit = Math.max(2, Math.min(28, Math.round((width * height) / 38000)))
    let drawn = 0
    for (const c of captions) {
      let box: Box | undefined
      if (p.showLabels && drawn < limit) {
        let x = 0,
          y = 0,
          n = 0
        for (const { screen } of c.members) {
          if (screen.x < 0 || screen.y < 0 || screen.x > width || screen.y > height) continue
          x += screen.x
          y += screen.y
          n++
        }
        if (n) {
          x = x / n - c.width / 2
          y /= n
          for (const offset of [-42, 17, -72, 47]) {
            const candidate = { x: Math.round(x), y: Math.round(y + offset), w: c.width, h: 24 }
            if (
              candidate.x < 8 ||
              candidate.y < 36 ||
              candidate.x + c.width > width - 56 ||
              candidate.y + 24 > height - 35
            )
              continue
            if (busy.some((b) => intersects(b, candidate))) continue
            box = candidate
            busy.push(box)
            drawn++
            break
          }
        }
      }
      c.button.style.visibility = box ? 'visible' : 'hidden'
      if (box) c.button.style.transform = 'translate(' + box.x + 'px,' + box.y + 'px)'
    }
  }

  // Build a compact screen-space picking index only when the camera moves.
  const cachedTransform = new THREE.Matrix4(),
    offset = new THREE.Vector3()
  let columns = 0,
    rows = 0,
    heads = new Int32Array(0),
    nextDot = new Int32Array(0)
  function project() {
    if (matrix.equals(cachedTransform) && dots.length === nextDot.length) return
    cachedTransform.copy(matrix)
    columns = Math.ceil(width / 32)
    rows = Math.ceil(height / 32)
    if (heads.length !== columns * rows) heads = new Int32Array(columns * rows)
    if (nextDot.length !== dots.length) nextDot = new Int32Array(dots.length)
    heads.fill(-1)
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i]
      const { x, y } = d.screen.copy(d.xyz).applyMatrix4(matrix)
      if (x < 0 || y < 0 || x >= width || y >= height) continue
      const cell = Math.floor(y / 32) * columns + Math.floor(x / 32)
      nextDot[i] = heads[cell]
      heads[cell] = i
    }
  }
  function draw(now: number) {
    frame = 0
    const spinning =
      p.spinning && p.is3D && !touches.size && !readingCaption && hover === null && dots.length > 0
    if (targetZoom !== zoom) {
      const t =
        reduced.matches || Math.abs(targetZoom - zoom) < 0.002
          ? 1
          : 1 - Math.exp(-Math.min(50, Math.max(1, now - last)) / 54)
      const next = zoom + t * (targetZoom - zoom)
      panX *= next / zoom
      panY *= next / zoom
      zoom = t === 1 ? targetZoom : next
    }
    if (spinning) yaw += Math.min(now - last, 50) * 0.00012
    last = now
    const scale = base * zoom
    matrix
      .makeRotationFromEuler(rotation.set(pitch, yaw, 0, 'XYZ'))
      .scale(new THREE.Vector3(scale, scale, scale))
    const o = offset.copy(pivot).applyMatrix4(matrix)
    matrix.setPosition((width - 34) / 2 + panX - o.x, height / 2 + panY - o.y, -o.z)
    project()
    if (dirty) emphasize()
    painter.draw(dots, links, matrix, scaleRadius(zoom), p.showEdges && p.edgeOpacity !== 0, dirty)
    dirty = false
    placeLabels()
    if (spinning || targetZoom !== zoom) schedule()
  }
  function resize() {
    cachedTransform.identity()
    width = Math.max(1, host.clientWidth)
    height = Math.max(1, host.clientHeight)
    painter.resize(width, height, Math.min(window.devicePixelRatio || 1, 2))
    for (const c of captions) c.width = c.button.offsetWidth
    dirty = true
    fit()
  }
  function magnify(factor: number, x = width / 2, y = height / 2) {
    const next = clamp(zoom * factor, 0.22, 64),
      ratio = next / zoom
    panX = panX * ratio + (x - (width - 34) / 2) * (1 - ratio)
    panY = panY * ratio + (y - height / 2) * (1 - ratio)
    targetZoom = zoom = next
    schedule()
  }
  function pick(v: XY, slop = 6) {
    let hit: number | null = null,
      best = Infinity
    const size = scaleRadius(zoom)
    const cx = Math.floor(v.x / 32),
      cy = Math.floor(v.y / 32)
    const span = Math.ceil(Math.max(slop, 9.4 * size * (p.nodeScale ?? 1) + 2) / 32)
    for (let y = Math.max(0, cy - span); y <= Math.min(rows - 1, cy + span); y++)
      for (let x = Math.max(0, cx - span); x <= Math.min(columns - 1, cx + span); x++)
        for (let i = heads[y * columns + x]; i >= 0; i = nextDot[i]) {
          const d = dots[i]
          if (!d) continue
          const r = Math.max(slop, apparentRadius(d, size) + 2)
          const score = ((v.x - d.screen.x) ** 2 + (v.y - d.screen.y) ** 2) / (r * r)
          if (score < 1 && score < best) {
            hit = d.id
            best = score
          }
        }
    return hit
  }
  function hoverAt(id: number | null) {
    if (hover === id) return
    hover = id
    canvas.style.cursor = id === null ? 'grab' : 'pointer'
    dirty = true
    schedule()
  }
  const local = (e: MouseEvent) => {
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y)
  let start: XY | null = null,
    dragging = false,
    pan = false
  canvas.onpointerdown = (e) => {
    if (touches.size >= 2) return
    targetZoom = zoom
    canvas.setPointerCapture(e.pointerId)
    const here = local(e)
    touches.set(e.pointerId, here)
    start = here
    dragging = touches.size > 1 || e.button !== 0
    pan = !p.is3D || e.shiftKey || e.button !== 0
    hoverAt(null)
    canvas.style.cursor = 'grabbing'
  }
  canvas.onpointermove = (e) => {
    const v = local(e),
      prev = touches.get(e.pointerId)
    if (!prev) {
      if (!touches.size && e.pointerType !== 'touch') hoverAt(pick(v))
      return
    }
    if (!dragging && start && dist(start, v) < 4) return
    dragging = true
    touches.set(e.pointerId, v)
    const dx = v.x - prev.x,
      dy = v.y - prev.y
    if (touches.size === 2) {
      const other = [...touches].find(([id]) => id !== e.pointerId)![1]
      magnify(
        Math.max(8, dist(v, other)) / Math.max(8, dist(prev, other)),
        (prev.x + other.x) / 2,
        (prev.y + other.y) / 2,
      )
      panX += dx / 2
      panY += dy / 2
    } else if (pan) {
      panX += dx
      panY += dy
    } else {
      yaw += dx * 0.007
      pitch = clamp(pitch - dy * 0.007, -1.48, 1.48)
    }
    schedule()
  }
  function release(e: PointerEvent) {
    if (!touches.delete(e.pointerId)) return
    if (touches.size === 0) {
      canvas.style.cursor = 'grab'
      if (!dragging && e.type === 'pointerup') {
        const id = pick(local(e), e.pointerType === 'touch' ? 15 : 6)
        p.onSelect(id === p.network.nodes.length ? null : id)
      }
      start = null
      schedule()
    }
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release
  canvas.onpointerleave = () => hoverAt(null)
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onwheel = (e) => {
    e.preventDefault()
    const v = local(e)
    hoverAt(null)
    magnify(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1) * 0.002, -0.7, 0.7)), v.x, v.y)
  }
  canvas.onkeydown = (e) => {
    switch (e.key) {
      case 'Home':
        fit()
        break
      case '+':
      case '=':
        magnify(1.25)
        break
      case '-':
        magnify(0.8)
        break
      case 'Escape':
        hoverAt(null)
        p.onSelect(null)
        break
      case 'ArrowUp':
        panY += 40
        break
      case 'ArrowDown':
        panY -= 40
        break
      case 'ArrowLeft':
        panX += 40
        break
      case 'ArrowRight':
        panX -= 40
        break
      default:
        return
    }
    e.preventDefault()
    schedule()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  function snapshot() {
    // WebGL discards its drawing buffer after compositing. Render and copy in
    // the same task so interactive rendering never needs preserveDrawingBuffer.
    cancelAnimationFrame(frame)
    draw(performance.now())
    const result = document.createElement('canvas')
    result.width = canvas.width
    result.height = canvas.height
    const ctx = result.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#080e18'
    ctx.fillRect(0, 0, result.width, result.height)
    ctx.drawImage(canvas, 0, 0)
    ctx.scale(canvas.width / width, canvas.height / height)
    const origin = canvas.getBoundingClientRect()
    ctx.font = '600 12px system-ui'
    for (const { button } of captions) {
      if (button.style.visibility !== 'visible') continue
      const rect = button.getBoundingClientRect(),
        x = rect.x - origin.x,
        y = rect.y - origin.y
      ctx.fillStyle = '#0a121fe8'
      ctx.beginPath()
      ctx.roundRect(x, y, rect.width, rect.height, 6)
      ctx.fill()
      ctx.fillStyle = button.style.getPropertyValue('--tint')
      ctx.beginPath()
      ctx.arc(x + 11, y + 12, 3, 0, 2 * Math.PI)
      ctx.fill()
      ctx.fillStyle = '#f4f8ff'
      ctx.fillText(button.textContent ?? '', x + 19, y + 16, Math.max(1, rect.width - 24))
    }
    ctx.fillStyle = '#76efd6'
    ctx.fillText(
      'Atlas  /  ' +
        { similarity: 'Similarity', companies: 'Employers', messages: 'Messages' }[p.mode],
      15,
      height - 15,
    )
    result.toBlob((blob) => {
      if (!blob) return
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'Atlas-' + p.mode + '.png'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    }, 'image/png')
  }
  const controls: MapControls = {
    snapshot,
    fit,
    zoom(factor) {
      targetZoom = clamp(targetZoom * factor, 0.22, 64)
      schedule()
    },
  }
  p.controls.current = controls
  build()
  resize()
  return {
    update(next: Props) {
      if (p === next) return
      const old = p
      p = next
      if (old.controls !== p.controls) {
        old.controls.current = null
        p.controls.current = controls
      }
      const reframe =
        old.network !== p.network ||
        old.mode !== p.mode ||
        old.is3D !== p.is3D ||
        !sameIds(old.ids, p.ids)
      const rebuild = reframe || !sameEdges(old.edges, p.edges)
      if (rebuild) build()
      if (reframe) fit()
      const restyle =
        rebuild ||
        old.selected !== p.selected ||
        old.highlight !== p.highlight ||
        old.sizeBy !== p.sizeBy ||
        old.edgeOpacity !== p.edgeOpacity ||
        old.nodeScale !== p.nodeScale ||
        !sameIds(old.path, p.path)
      if (
        !restyle &&
        old.showLabels === p.showLabels &&
        old.showEdges === p.showEdges &&
        old.spinning === p.spinning
      )
        return
      if (!reframe && p.selected !== null && old.selected !== p.selected) {
        const pos = index.get(p.selected)?.xyz.clone().applyMatrix4(matrix)
        if (pos && (pos.x < 65 || pos.x > width - 85 || pos.y < 75 || pos.y > height - 60)) {
          panX += width / 2 - pos.x
          panY += height / 2 - pos.y
        }
      }
      dirty ||= restyle
      schedule()
    },
    dispose() {
      observer.disconnect()
      cancelAnimationFrame(frame)
      p.controls.current = null
      painter.dispose()
      host.replaceChildren()
    },
  }
}

export function NetworkMap(props: Props) {
  const host = useRef<HTMLDivElement>(null)
  const map = useRef<ReturnType<typeof createMap> | null>(null)
  const first = useRef(props)
  first.current = props
  useLayoutEffect(() => {
    const instance = createMap(host.current!, first.current)
    map.current = instance
    return () => {
      instance.dispose()
      map.current = null
    }
  }, [])
  useLayoutEffect(() => {
    map.current?.update(props)
  })
  return <div ref={host} className="atlas-map" />
}
