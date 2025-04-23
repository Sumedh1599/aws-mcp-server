#!/bin/bash

# Build the TypeScript code
echo "Building TypeScript..."
npm run build

# Start the MCP server
echo "Starting AWS MCP Server..."
node build/index.js
