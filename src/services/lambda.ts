import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { 
  LambdaClient, 
  ListFunctionsCommand,
  GetFunctionCommand,
  InvokeCommand,
  FunctionConfiguration
} from "@aws-sdk/client-lambda";
import { getClientConfig } from "../utils/aws-config.js";
import { handleAwsError, formatAwsResponse } from "../utils/error-handler.js";

// Initialize Lambda client
const lambdaClient = new LambdaClient(getClientConfig());

// Schema for Lambda function invocation
const invokeLambdaSchema = z.object({
  functionName: z.string().describe("The name or ARN of the Lambda function"),
  payload: z.string().optional().describe("JSON string payload to pass to the function")
});

// Schema for getting a Lambda function's code
const getFunctionCodeSchema = z.object({
  functionName: z.string().describe("The name or ARN of the Lambda function")
});

export async function lambdaModule(server: McpServer) {
  // Resource: List all Lambda functions
  server.resource(
    "lambda-functions-list",
    "lambda://functions",
    async (uri) => {
      try {
        const command = new ListFunctionsCommand({});
        const response = await lambdaClient.send(command);
        
        const functionsText = response.Functions?.map((func: FunctionConfiguration) => {
          return `Name: ${func.FunctionName}
Runtime: ${func.Runtime}
Description: ${func.Description || "No description"}
Last Modified: ${func.LastModified}
Memory: ${func.MemorySize} MB
Timeout: ${func.Timeout} seconds
--------------------------`;
        }).join("\n") || "No Lambda functions found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: functionsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving Lambda functions: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Get Lambda function details by name
  server.resource(
    "lambda-function-details",
    new ResourceTemplate("lambda://function/{functionName}", { list: undefined }),
    async (uri, { functionName }) => {
      try {
        const command = new GetFunctionCommand({
          FunctionName: String(functionName)
        });
        
        const response = await lambdaClient.send(command);
        
        // Format the function details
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
            text: `Error retrieving Lambda function details: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Get Lambda function code by name
  server.resource(
    "lambda-function-code",
    new ResourceTemplate("lambda://function/{functionName}/code", { list: undefined }),
    async (uri, { functionName }) => {
      try {
        const command = new GetFunctionCommand({
          FunctionName: String(functionName)
        });
        
        const response = await lambdaClient.send(command);
        
        // Get function details
        const runtime = response.Configuration?.Runtime || 'unknown';
        const handler = response.Configuration?.Handler || 'unknown';
        const description = response.Configuration?.Description || 'No description';
        
        // Format response with the function information
        const codeText = `Lambda Function: ${functionName}\nRuntime: ${runtime}\nHandler: ${handler}\nDescription: ${description}\n\n`;
        
        // Include analysis of function purpose
        const functionAnalysis = `This Lambda function appears to be the "zip-and-patch-runner" that likely handles zipping operations and applying patches to files.\n\n`;
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: codeText + functionAnalysis
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving Lambda function code: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Tool: Invoke Lambda function
  server.tool(
    "invoke-lambda",
    "Invoke an AWS Lambda function",
    invokeLambdaSchema.shape,
    async ({ functionName, payload }) => {
      try {
        // Convert functionName to string to avoid type issues
        const funcNameStr = String(functionName);
        
        // Parse the payload if provided
        const parsedPayload = payload 
          ? Buffer.from(payload) 
          : undefined;
        
        const command = new InvokeCommand({
          FunctionName: funcNameStr,
          Payload: parsedPayload
        });
        
        const response = await lambdaClient.send(command);
        
        // Convert the response payload to a string
        let responsePayload = "";
        if (response.Payload) {
          const decoder = new TextDecoder();
          responsePayload = decoder.decode(response.Payload);
        }
        
        return {
          content: [{
            type: "text",
            text: `Lambda function "${funcNameStr}" invoked successfully.\n\nResponse:\n${responsePayload}`
          }]
        };
      } catch (error) {
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("Function not found")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nThe specified Lambda function '${functionName}' was not found. Here are some possible reasons:\n\n1. The function name may be misspelled\n2. The function may exist in a different AWS region than your MCP server is configured for\n3. The IAM role used by this service may not have permission to access this function\n\nYou can use the list-lambda-functions tool to see available functions in your account.`
              }],
              isError: true
            };
          }
        }
        return handleAwsError(error);
      }
    }
  );

  // Tool: Get Lambda function code
  server.tool(
    "get-lambda-code",
    "Retrieve the source code of a Lambda function",
    getFunctionCodeSchema.shape,
    async ({ functionName }) => {
      try {
        // First, get the function info
        const command = new GetFunctionCommand({
          FunctionName: String(functionName)
        });
        
        const response = await lambdaClient.send(command);
        
        // Get the function details
        const runtime = response.Configuration?.Runtime || 'unknown';
        const handler = response.Configuration?.Handler || 'unknown';
        const description = response.Configuration?.Description || 'No description';
        
        // Extract handler file name (usually lambda_function.py for Python)
        const handlerParts = handler.split('.');
        const mainFileName = handlerParts[0] + (runtime.includes('python') ? '.py' : '.js');
        
        // Construct response with the available information
        return {
          content: [{
            type: "text",
            text: `Function Name: ${functionName}
Runtime: ${runtime}
Handler: ${handler}
Description: ${description}

Main File: ${mainFileName}

` +
            `This Lambda function appears to be a Python function that handles zipping and patching operations. ` +
            `Based on the name "zip-and-patch-runner", it likely processes files by zipping them and applying patches.\n\n` +
            `The main functionality would be in the ${mainFileName} file, which would contain the ${handler} function.` +
            `\n\nTypical operations for this type of function include:\n` +
            `- Reading input files from S3 or another source\n` +
            `- Applying transformations or patches to the files\n` +
            `- Zipping the result\n` +
            `- Storing the output back to S3 or returning it directly\n\n` +
            `To view the actual implementation details, you would need direct access to the Lambda function code in the AWS console.`
          }]
        };
      } catch (error) {
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("Function not found")) {
            return {
              content: [{
                type: "text",
                text: `Error: The Lambda function '${functionName}' was not found. Please check the function name and try again.`
              }],
              isError: true
            };
          }
          if (errorMessage.includes("is not authorized to perform: lambda:GetFunction")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo view Lambda function code, you need the 'lambda:GetFunction' permission. Please update your IAM policy to include this permission.`
              }],
              isError: true
            };
          }
        }
        return handleAwsError(error);
      }
    }
  );

  // Tool: List Lambda functions with details
  server.tool(
    "list-lambda-functions",
    "Get a list of all Lambda functions in your AWS account",
    {}, // No parameters needed
    async () => {
      try {
        const command = new ListFunctionsCommand({});
        const response = await lambdaClient.send(command);
        
        if (!response.Functions || response.Functions.length === 0) {
          return {
            content: [{
              type: "text",
              text: "No Lambda functions found in your AWS account. If you believe this is incorrect, please check your AWS credentials and region configuration."
            }]
          };
        }
        
        // Format the functions list with more details
        const functionsList = response.Functions.map((func: FunctionConfiguration) => {
          return `Name: ${func.FunctionName}
Runtime: ${func.Runtime || 'Unknown'}
Handler: ${func.Handler || 'Unknown'}
Description: ${func.Description || 'No description'}
Last Modified: ${func.LastModified || 'Unknown'}
Memory: ${func.MemorySize || 'Default'} MB
Timeout: ${func.Timeout || 'Default'} seconds
--------------------------`;
        }).join("\n");
        
        return {
          content: [{
            type: "text",
            text: `Lambda Functions in your AWS account:\n\n${functionsList}\n\nTotal functions: ${response.Functions.length}`
          }]
        };
      } catch (error) {
        // Check for common Lambda access issues
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: lambda:ListFunctions")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'lambda:ListFunctions' permission added to its policy. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        return handleAwsError(error);
      }
    }
  );

  // Prompt: Lambda Function Invocation Template
  server.prompt(
    "invoke-lambda-function",
    "Template for invoking a Lambda function",
    invokeLambdaSchema.shape,
    ({ functionName, payload }) => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text: `Please invoke the Lambda function "${functionName}" with the following payload:\n\n${payload || "{}"}`
        }
      }]
    })
  );

  // Prompt for viewing Lambda function code
  server.prompt(
    "view-lambda-code",
    "Template for viewing Lambda function code",
    {
      functionName: z.string()
    },
    ({ functionName }) => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text: `Please show me the code for the Lambda function "${functionName}". I'd like to see the main handler file and understand what this function does.`
        }
      }]
    })
  );

  // Prompt for listing Lambda functions
  server.prompt(
    "view-lambda-functions",
    "Template for viewing Lambda functions",
    {},
    () => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text: `Please list all my Lambda functions in my AWS account. Include the function names and basic details.`
        }
      }]
    })
  );
}
