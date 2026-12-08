# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in this repository, please
report it privately by email to security@melxis.com.

Helpful information to include:

- A description of the vulnerability
- Steps to reproduce the issue
- The potential impact

We review reports on a best-effort basis. Please allow reasonable time
for a response before any public disclosure.

## Scope

This repository contains plugin manifests, skill definitions, and MCP configuration files. Security concerns may include:

- Misconfigured MCP server URLs that could lead to credential leakage
- Skill instructions that could lead to unintended data exposure
- Plugin manifest issues that could affect tool permissions

## MCP Server Security

The Melxis MCP server (`mcp.melxis.com`) uses OAuth 2.1 for authentication. All communication is encrypted via TLS. For security concerns related to the MCP server itself, please contact security@melxis.com.

## Local Behavior

This toolkit ships no scripts and registers no lifecycle hooks. What a client installs is Markdown (skills) and JSON (manifests and the MCP configuration), so nothing from the toolkit runs on your machine or creates local state.

Data reaches Melxis when the agent or user calls MCP tools through the OAuth-authenticated MCP connection.
