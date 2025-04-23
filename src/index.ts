import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

// Import AWS service modules
import { lambdaModule } from "./services/lambda.js";
import { codebuildModule } from "./services/codebuild.js";
import { cloudwatchModule } from "./services/cloudwatch.js";
import { apigatewayModule } from "./services/apigateway.js";
import { s3Module } from "./services/s3.js";
import { dynamodbModule } from "./services/dynamodb.js";
import { iamModule } from "./services/iam.js";
import { billingModule } from "./services/billing.js";

// Create and configure the MCP server
async function main() {
  console.error("Starting AWS MCP Server...");
  
  // Create the MCP server
  const server = new McpServer({
    name: "AWS MCP Server",
    version: "1.0.0",
    capabilities: {
      tools: {
        listChanged: true
      },
      resources: {
        listChanged: true,
        subscribe: true
      },
      prompts: {
        listChanged: true
      }
    }
  });

  try {
    // Register AWS service modules
    await lambdaModule(server);
    await codebuildModule(server);
    await cloudwatchModule(server);
    await apigatewayModule(server);
    await s3Module(server);
    await dynamodbModule(server);
    await iamModule(server);
    await billingModule(server);

    // Create and connect to the transport
    const transport = new StdioServerTransport();
    await server.connect(transport);
    
    console.error("AWS MCP Server started successfully");
  } catch (error) {
    console.error("Error starting AWS MCP Server:", error);
    process.exit(1);
  }
}

// Start the server
main().catch(error => {
  console.error("Unhandled error:", error);
  process.exit(1);
});
