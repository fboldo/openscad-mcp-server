# OpenSCAD MCP Server

[![npm version](https://img.shields.io/npm/v/openscad-mcp-server.svg)](https://www.npmjs.com/package/openscad-mcp-server)
[![npm downloads](https://img.shields.io/npm/dt/openscad-mcp-server.svg)](https://www.npmjs.com/package/openscad-mcp-server)
[![CI](https://github.com/fboldo/openscad-mcp-server/actions/workflows/ci.yml/badge.svg)](https://github.com/fboldo/openscad-mcp-server/actions/workflows/ci.yml)

An MCP (Model Context Protocol) server that renders **PNG previews** and **STL geometry** from OpenSCAD (SCAD) source code. It is designed to support **iterative, agent-driven CAD workflows**, where models can be previewed visually and exported for downstream use (e.g. fabrication, simulation, or inspection).

⚠️ **Beta**  
This MCP server is currently in beta. Performance, APIs, and capabilities may change. Issues and contributions are welcome.

## Use cases

- **Iterative agent-driven modeling**  
  Agents generate or modify OpenSCAD source, render PNG previews to evaluate shape and proportions, and refine the model across multiple turns.

- **Geometry artifact generation within MCP contexts**  
  Agents export STL files as concrete geometry artifacts that can be passed to downstream tools, stored, inspected, or handed off to other MCP-enabled systems.

- **Visual grounding for parametric design**  
  PNG previews provide visual grounding for parametric or programmatic SCAD code, reducing hallucination and enabling agents to reason about spatial changes.

- **Design validation and comparison**  
  Agents can render multiple variants of a model (e.g. parameter sweeps) and visually compare results before deciding which geometry to persist or export.

## Available Tools

- `render_scad_png`: Renders a PNG preview image from SCAD source.
  - Input: `scadCode` (string), optional `width`/`height` (numbers), optional `cameraPreset` and optional `cameraPosition`
    - `cameraPreset`: one of `isometric`, `front`, `back`, `left`, `right`, `top`, `bottom`
    - `cameraPosition`: `{ x, y, z }`
  - Output: MCP `ImageContent`
- `export_scad_stl`: Exports an STL generated from SCAD source.
  - Input: `scadCode` (string), optional `filename` (string)
  - Output: MCP embedded resource (STL)

Both tools render on a worker thread, so the server stays responsive during long renders and a cancelled call stops its render immediately.

## Protocol support

The server speaks both the **2026-07-28** MCP revision and the **2025-era** revisions (2024-11-05 through 2025-11-25), over stdio and HTTP. The client's first message picks the revision, so existing clients keep working unchanged.

| Feature                                                                                                           | 2025-era clients  | 2026-07-28 clients |
| ----------------------------------------------------------------------------------------------------------------- | ----------------- | ------------------ |
| Tools (`render_scad_png`, `export_scad_stl`)                                                                      | ✅ inline results | ✅ inline results  |
| [Skills extension](https://modelcontextprotocol.io/extensions/skills/overview) (`io.modelcontextprotocol/skills`) | ✅                | ✅                 |
| [Tasks extension](https://modelcontextprotocol.io/extensions/tasks/overview) (`io.modelcontextprotocol/tasks`)    | —                 | ✅                 |

### Tasks

When a 2026-07-28 client declares the Tasks extension, `render_scad_png` and `export_scad_stl` return a task handle (`resultType: "task"`) at once instead of blocking. The client polls `tasks/get` for the result and can stop a render with `tasks/cancel`. Tasks and their results are kept in memory for 15 minutes. Clients that don't declare the extension get the result inline, as before.

## Skill

This repository also includes an [OpenSCAD iterative modeling skill](skills/openscad-iterative-modeling/SKILL.md) that demonstrates how to use this MCP server to support an iterative SCAD → PNG → critique → refine loop.

The skill ships with the server: it is served through the MCP Skills extension (`skills/list`, `skills/get`, and `skill://openscad-iterative-modeling/SKILL.md` via `resources/read`), so clients that support the extension discover it without a separate install.

## Limitations

- **Performance**: Rendering complex SCAD models can be slow, especially in a WASM environment.
- **Feature support**: Not all OpenSCAD features may be fully supported or may have limitations in the WASM version.
- **Fonts**: Text rendering is not currently supported. Support is planned for a future release.

## Installation

The published package is intended to run over stdio and needs Node.js 20 or later. Configure it in your MCP client using `npx`:

```json
{
  "mcpServers": {
    "openscad": {
      "command": "npx",
      "args": ["-y", "openscad-mcp-server"]
    }
  }
}
```

To run it over HTTP instead (e.g. in Docker), pass `--http`:

```bash
MCP_PORT=3000 npx -y openscad-mcp-server --http
```

The server exposes `GET /health` and a stateless streamable HTTP MCP endpoint at `POST /mcp`. Each request gets a fresh server instance, so the endpoint can be scaled horizontally. Tasks are held in process memory, though, so route a client's `tasks/get` calls to the instance that created the task.

### Using the Skill

[Agents skills](https://github.com/agentskills/agentskills) are a simple, open format for giving agents new capabilities and expertise.

If your client doesn't support the MCP Skills extension yet, install the skill with the [skills CLI](https://github.com/vercel-labs/skills):

```bash
npx skills add fboldo/openscad-mcp-server --skill openscad-iterative-modeling
```

## Local development

- Install deps: `bun install`
- Stdio (matches how clients run it): `bun index.ts --stdio`
- HTTP (useful for manual testing): `bun index.ts` (or `--http`)
  - Port: `MCP_PORT` (default `3000`)
  - Endpoints: `GET /health`, MCP at `POST /mcp`
- MCP Inspector: `bun run dev`

## Similar Projects

- [jhacksman/OpenSCAD-MCP-Server](https://github.com/jhacksman/OpenSCAD-MCP-Server)
  This project provides a different approach relying on generating images from user prompts, followed by 3D reconstruction and even 3D printer discovery. It's a very interesting project, and I recommend checking it out if you are interested in OpenSCAD and MCP servers.

- [petrijr/openscad-mcp](https://github.com/petrijr/openscad-mcp)
  Similar to this project, but it uses a Python-based server and relies on the OpenSCAD CLI for rendering.

## Relevant Links

- [OpenSCAD](https://openscad.org/)
- [OpenSCAD WASM](https://github.com/openscad/openscad-wasm)
- [Model Context Protocol (MCP)](https://modelcontextprotocol.org/)
- [Bun](https://bun.sh/)

## License

MIT — see [LICENSE](LICENSE).
