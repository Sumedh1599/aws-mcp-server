import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  APIGatewayClient,
  GetRestApisCommand,
  GetResourcesCommand,
  GetStagesCommand,
  GetMethodCommand,
  CreateDeploymentCommand,
  GetRestApiCommand
} from "@aws-sdk/client-api-gateway";
import { getClientConfig } from "../utils/aws-config.js";
import { handleAwsError, formatAwsResponse } from "../utils/error-handler.js";

// Initialize API Gateway client
const apigatewayClient = new APIGatewayClient(getClientConfig());

// Schemas for API Gateway operations
const getApiMethodSchema = z.object({
  restApiId: z.string().describe("The ID of the REST API"),
  resourceId: z.string().describe("The ID of the resource"),
  httpMethod: z.string().describe("The HTTP method (GET, POST, PUT, DELETE, etc.)")
});

const createDeploymentSchema = z.object({
  restApiId: z.string().describe("The ID of the REST API"),
  stageName: z.string().describe("The name of the stage to deploy to"),
  stageDescription: z.string().optional().describe("The description of the stage"),
  description: z.string().optional().describe("The description of the deployment")
});

export async function apigatewayModule(server: McpServer) {
  // Resource: List API Gateway APIs
  server.resource(
    "apigateway-apis-list",
    "apigateway://apis",
    async (uri) => {
      try {
        const command = new GetRestApisCommand({});
        const response = await apigatewayClient.send(command);
        
        const apisText = response.items?.map(api => {
          return `API ID: ${api.id}
Name: ${api.name}
Description: ${api.description || "No description"}
Created: ${api.createdDate?.toISOString() || "Unknown"}
Version: ${api.version || "Unknown"}
--------------------------`;
        }).join("\n") || "No API Gateway APIs found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: apisText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving API Gateway APIs: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Get API Gateway API details
  server.resource(
    "apigateway-api-details",
    new ResourceTemplate("apigateway://api/{apiId}", { list: undefined }),
    async (uri, { apiId }) => {
      try {
        const command = new GetRestApiCommand({
          restApiId: String(apiId)
        });
        
        const response = await apigatewayClient.send(command);
        
        // Format the API details
        const details = formatAwsResponse(response);
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: details
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving API Gateway API details: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: List API Gateway API resources
  server.resource(
    "apigateway-api-resources",
    new ResourceTemplate("apigateway://api/{apiId}/resources", { list: undefined }),
    async (uri, { apiId }) => {
      try {
        const command = new GetResourcesCommand({
          restApiId: String(apiId)
        });
        
        const response = await apigatewayClient.send(command);
        
        const resourcesText = response.items?.map(resource => {
          // Format the resource methods
          const methods = resource.resourceMethods 
            ? Object.keys(resource.resourceMethods).join(", ") 
            : "None";
          
          return `Resource ID: ${resource.id}
Path: ${resource.path}
Methods: ${methods}
--------------------------`;
        }).join("\n") || "No resources found for this API";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: resourcesText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving API Gateway resources: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: List API Gateway API stages
  server.resource(
    "apigateway-api-stages",
    new ResourceTemplate("apigateway://api/{apiId}/stages", { list: undefined }),
    async (uri, { apiId }) => {
      try {
        const command = new GetStagesCommand({
          restApiId: String(apiId)
        });
        
        const response = await apigatewayClient.send(command);
        
        const stagesText = response.item?.map(stage => {
          return `Stage Name: ${stage.stageName}
Deployment ID: ${stage.deploymentId}
Created: ${stage.createdDate?.toISOString() || "Unknown"}
Last Updated: ${stage.lastUpdatedDate?.toISOString() || "Unknown"}
Description: ${stage.description || "No description"}
--------------------------`;
        }).join("\n") || "No stages found for this API";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: stagesText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving API Gateway stages: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Tool: Get API method details
  server.tool(
    "get-api-method",
    "Get details of an API Gateway method",
    getApiMethodSchema.shape,
    async ({ restApiId, resourceId, httpMethod }) => {
      try {
        const command = new GetMethodCommand({
          restApiId: String(restApiId),
          resourceId: String(resourceId),
          httpMethod: String(httpMethod)
        });
        
        const response = await apigatewayClient.send(command);
        
        // Format the method details
        const methodDetails = formatAwsResponse(response);
        
        return {
          content: [{
            type: "text",
            text: `Method details for ${httpMethod} on resource ${resourceId} of API ${restApiId}:\n\n${methodDetails}`
          }]
        };
      } catch (error) {
        return handleAwsError(error);
      }
    }
  );

  // Tool: Create API deployment
  server.tool(
    "create-api-deployment",
    "Create a new deployment for an API Gateway API",
    createDeploymentSchema.shape,
    async ({ restApiId, stageName, stageDescription, description }) => {
      try {
        const command = new CreateDeploymentCommand({
          restApiId: String(restApiId),
          stageName: String(stageName),
          stageDescription,
          description
        });
        
        const response = await apigatewayClient.send(command);
        
        return {
          content: [{
            type: "text",
            text: `Successfully created deployment for API ${restApiId} to stage ${stageName}.\nDeployment ID: ${response.id}\nCreated: ${response.createdDate?.toISOString()}`
          }]
        };
      } catch (error) {
        return handleAwsError(error);
      }
    }
  );

  // Tool: List API Gateway APIs
  server.tool(
    "list-api-gateway-apis",
    "List all API Gateway APIs in your AWS account",
    {}, // No parameters needed
    async () => {
      try {
        const command = new GetRestApisCommand({});
        const response = await apigatewayClient.send(command);
        
        if (!response.items || response.items.length === 0) {
          return {
            content: [{
              type: "text",
              text: "No API Gateway APIs found in your AWS account. If you believe this is incorrect, please check your AWS credentials and region configuration."
            }]
          };
        }
        
        // Format the API list with detailed information
        const apisList = response.items.map(api => {
          return `- ${api.name} (ID: ${api.id})
  Description: ${api.description || 'No description'}
  Created: ${api.createdDate?.toISOString() || 'Unknown'}`;
        }).join('\n\n');
        
        return {
          content: [{
            type: "text",
            text: `API Gateway APIs in your AWS account:\n\n${apisList}\n\nTotal APIs: ${response.items.length}`
          }]
        };
      } catch (error) {
        // Check for common API Gateway access issues
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: apigateway:GET")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'apigateway:GET' permission added to its policy. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        return handleAwsError(error);
      }
    }
  );

  // Prompt: API Gateway Deployment Template
  server.prompt(
    "deploy-api",
    "Template for deploying an API Gateway API",
    {
      apiId: z.string(),
      stageName: z.string(),
      description: z.string().optional()
    },
    ({ apiId, stageName, description }) => {
      let promptText = `Please deploy the API Gateway API with ID "${apiId}" to the stage "${stageName}"`;
      
      if (description) {
        promptText += ` with the description: "${description}"`;
      }
      
      return {
        messages: [{
          role: "user",
          content: {
            type: "text",
            text: promptText
          }
        }]
      };
    }
  );

  // Prompt: API Gateway Resources Template
  server.prompt(
    "view-api-resources",
    "Template for viewing API Gateway resources",
    {
      apiId: z.string()
    },
    ({ apiId }) => {
      return {
        messages: [{
          role: "user",
          content: {
            type: "text",
            text: `Please show me all the resources for the API Gateway API with ID "${apiId}".`
          }
        }]
      };
    }
  );

  // Prompt for listing API Gateway APIs
  server.prompt(
    "view-api-gateway-apis",
    "Template for viewing API Gateway APIs",
    {},
    () => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text: `Please list all the API Gateway APIs in my AWS account.`
        }
      }]
    })
  );
}
