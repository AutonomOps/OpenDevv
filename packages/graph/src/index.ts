/**
 * opendevv-graph/index.ts: public surface of OpenDevv-Graph.
 *
 * OpenDevv-Graph indexes a repository into a code knowledge graph (symbols, imports, calls, heritage, clusters and
 * execution flows) inside the browser and answers the questions a coding agent needs before it edits: what is
 * relevant (query), what is around a symbol (context), what breaks (impact, detect_changes), how two symbols connect
 * (trace), what a rename touches (rename), plus structural checks and an HTTP route map.
 *
 *   indexer.ts   CodeGraph, ensureGraph / graphFor / watchWorkspace / dropGraph, graphConfig
 *   api.ts       query, context, impact, trace, detectChanges, rename, check, routeMap, resources, prompts
 *   lookup.ts    graphLookup, contextSection, graphAgentTools, graphImpactCheck (harness integration)
 *   layout.ts    buildScene for the overlay; GraphCanvas.tsx draws it
 *   provenance   EXTRACTED / INFERRED / AMBIGUOUS tags, RRF ranking, proof paths, explain, scoped subgraphs
 *   analysis     god nodes, surprising connections, suggested questions, report, wiki, area skills, where, benchmark
 *   knowledge    rationale comments, docs ↔ code mentions, stale docs, packages, affected, testsFor
 *   security     taint-lite source → sink flows
 *   gql          Cypher-shaped single-hop pattern queries
 *   multi        apiImpact, toolMap, cross-repository query and links, change collisions
 *   memory       query log and lessons (useful / dead end / corrected) that boost ranking
 *   exporters    node-link JSON, GraphML, Mermaid, Cypher
 */
export * from './types';
export * from './indexer';
export * from './api';
export * from './lookup';
export * from './layout';
export * from './provenance';
export * from './analysis';
export * from './knowledge';
export * from './security';
export * from './gql';
export * from './multi';
export * from './memory';
export * from './exporters';
export * from './shapes';
export * from './mcp';
export * from './media';
export { parseFile, langOf } from './parse';
export { GraphCanvas } from './GraphCanvas';
export { graphSkin, setGraphSkin, onGraphSkin } from './skin';
export type { GraphSkin } from './paint';
