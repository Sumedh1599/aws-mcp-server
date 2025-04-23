import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  DynamoDBClient,
  ListTablesCommand,
  DescribeTableCommand
} from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  ScanCommand,
  GetCommand,
  PutCommand,
  DeleteCommand,
  QueryCommand
} from "@aws-sdk/lib-dynamodb";
import { getClientConfig } from "../utils/aws-config.js";
import { handleAwsError, formatAwsResponse } from "../utils/error-handler.js";

// Initialize DynamoDB clients
const dynamoClient = new DynamoDBClient(getClientConfig());
const docClient = DynamoDBDocumentClient.from(dynamoClient);

// Schemas for DynamoDB operations
const getItemSchema = z.object({
  tableName: z.string().describe("The DynamoDB table name"),
  key: z.string().describe("Key to identify the item in JSON format")
});

const putItemSchema = z.object({
  tableName: z.string().describe("The DynamoDB table name"),
  item: z.string().describe("The item to put into the table in JSON format")
});

const deleteItemSchema = z.object({
  tableName: z.string().describe("The DynamoDB table name"),
  key: z.string().describe("Key to identify the item to delete in JSON format")
});

const queryTableSchema = z.object({
  tableName: z.string().describe("The DynamoDB table name"),
  keyCondition: z.string().describe("The key condition expression (e.g., 'UserId = :userId')"),
  expressionValues: z.string().describe("Values for the key condition expression in JSON format (e.g., '{ \":userId\": \"user123\" }')"),
  indexName: z.string().optional().describe("Name of a secondary index to query"),
  limit: z.number().optional().describe("Maximum number of items to return")
});

export async function dynamodbModule(server: McpServer) {
  // Resource: List all DynamoDB tables
  server.resource(
    "dynamodb-tables-list",
    "dynamodb://tables",
    async (uri) => {
      try {
        const command = new ListTablesCommand({});
        const response = await dynamoClient.send(command);
        
        const tablesText = response.TableNames?.join("\n") || "No DynamoDB tables found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: tablesText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving DynamoDB tables: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Get DynamoDB table details
  server.resource(
    "dynamodb-table-details",
    new ResourceTemplate("dynamodb://{tableName}", { list: undefined }),
    async (uri, { tableName }) => {
      try {
        const command = new DescribeTableCommand({
          TableName: String(tableName)
        });
        
        const response = await dynamoClient.send(command);
        
        // Format the table details
        const details = formatAwsResponse(response.Table);
        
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
            text: `Error retrieving DynamoDB table details: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Scan DynamoDB table
  server.resource(
    "dynamodb-table-scan",
    new ResourceTemplate("dynamodb://{tableName}/scan?limit={limit}", { list: undefined }),
    async (uri, { tableName, limit }) => {
      try {
        const limitNum = limit ? parseInt(String(limit)) : undefined;
        
        const command = new ScanCommand({
          TableName: String(tableName),
          Limit: limitNum
        });
        
        const response = await docClient.send(command);
        
        // Format the items
        const itemsText = formatAwsResponse(response.Items);
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: itemsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error scanning DynamoDB table: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Tool: Get item from DynamoDB table
  server.tool(
    "get-dynamodb-item",
    "Get an item from a DynamoDB table by its key",
    getItemSchema.shape,
    async ({ tableName, key }) => {
      // Parse the key from JSON string
      const parsedKey = JSON.parse(key);
      try {
        const tableNameStr = String(tableName);
        const command = new GetCommand({
          TableName: tableNameStr,
          Key: parsedKey
        });
        
        const response = await docClient.send(command);
        
        if (!response.Item) {
          return {
            content: [{
              type: "text",
              text: `No item found in table "${tableNameStr}" with the provided key.`
            }]
          };
        }
        
        return {
          content: [{
            type: "text",
            text: `Item from ${tableNameStr}:\n\n${formatAwsResponse(response.Item)}`
          }]
        };
      } catch (error) {
        // Provide more specific guidance for common DynamoDB errors
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: dynamodb:GetItem")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'dynamodb:GetItem' permission added to its policy for the table '${tableName}'. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        return handleAwsError(error);
      }
    }
  );

  // Tool: Put item into DynamoDB table
  server.tool(
    "put-dynamodb-item",
    "Put an item into a DynamoDB table",
    putItemSchema.shape,
    async ({ tableName, item }) => {
      // Parse the item from JSON string
      const parsedItem = JSON.parse(item);
      try {
        const tableNameStr = String(tableName);
        const command = new PutCommand({
          TableName: tableNameStr,
          Item: parsedItem
        });
        
        await docClient.send(command);
        
        return {
          content: [{
            type: "text",
            text: `Successfully put item into table "${tableNameStr}".`
          }]
        };
      } catch (error) {
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: dynamodb:PutItem")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'dynamodb:PutItem' permission added to its policy for the table '${tableName}'. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        return handleAwsError(error);
      }
    }
  );

  // Tool: Delete item from DynamoDB table
  server.tool(
    "delete-dynamodb-item",
    "Delete an item from a DynamoDB table by its key",
    deleteItemSchema.shape,
    async ({ tableName, key }) => {
      // Parse the key from JSON string
      const parsedKey = JSON.parse(key);
      try {
        const tableNameStr = String(tableName);
        const command = new DeleteCommand({
          TableName: tableNameStr,
          Key: parsedKey
        });
        
        await docClient.send(command);
        
        return {
          content: [{
            type: "text",
            text: `Successfully deleted item from table "${tableNameStr}".`
          }]
        };
      } catch (error) {
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: dynamodb:DeleteItem")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'dynamodb:DeleteItem' permission added to its policy for the table '${tableName}'. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        return handleAwsError(error);
      }
    }
  );

  // Tool: Query DynamoDB table with better error handling
  server.tool(
    "query-dynamodb-table",
    "Query a DynamoDB table using key condition expressions",
    queryTableSchema.shape,
    async ({ tableName, keyCondition, expressionValues, indexName, limit }) => {
      try {
        // Ensure we have string parameters
        const tableNameStr = String(tableName);
        const keyConditionStr = String(keyCondition);
        
        // Parse expression values from JSON string - try/catch for better error messages
        let parsedExpressionValues;
        try {
          parsedExpressionValues = JSON.parse(expressionValues);
        } catch (parseError) {
          return {
            content: [{
              type: "text",
              text: `Error parsing expressionValues JSON: ${parseError instanceof Error ? parseError.message : String(parseError)}\n\nPlease ensure your expressionValues parameter is valid JSON. Example: { ":userId": "user123" }`
            }],
            isError: true
          };
        }
        
        // Execute the query with proper type handling
        const command = new QueryCommand({
          TableName: tableNameStr,
          KeyConditionExpression: keyConditionStr,
          ExpressionAttributeValues: parsedExpressionValues,
          IndexName: indexName ? String(indexName) : undefined,
          Limit: limit
        });
        
        const response = await docClient.send(command);
        
        // Handle empty results
        if (!response.Items || response.Items.length === 0) {
          return {
            content: [{
              type: "text",
              text: `Query executed successfully, but no matching items were found in table "${tableNameStr}" with the provided condition.`
            }]
          };
        }
        
        return {
          content: [{
            type: "text",
            text: `Query results from ${tableNameStr} (${response.Items.length} items found):\n\n${formatAwsResponse(response.Items)}`
          }]
        };
      } catch (error) {
        // Provide more specific guidance for common DynamoDB errors
        if (error instanceof Error) {
          const errorMessage = error.message;
          
          // Permission issues
          if (errorMessage.includes("is not authorized to perform: dynamodb:Query")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nThis is a permissions issue. The IAM role or user being used by this service needs the 'dynamodb:Query' permission for table '${tableName}'.\n\nTo fix this, add the following to your IAM policy:\n\n{
  "Effect": "Allow",
  "Action": "dynamodb:Query",
  "Resource": [
    "arn:aws:dynamodb:<region>:<account-id>:table/${tableName}",
    "arn:aws:dynamodb:<region>:<account-id>:table/${tableName}/index/*"
  ]
}`
              }],
              isError: true
            };
          }
          
          // Table doesn't exist
          if (errorMessage.includes("Requested resource not found")) {
            return {
              content: [{
                type: "text",
                text: `Error: The table "${tableName}" does not exist or is not accessible.\n\nPlease check:\n1. The table name is spelled correctly\n2. The table exists in the current AWS region\n3. Your IAM role has the correct permissions\n\nYou can use the "dynamodb://tables" resource to list available tables.`
              }],
              isError: true
            };
          }
          
          // Invalid key condition expression
          if (errorMessage.includes("Invalid KeyConditionExpression")) {
            return {
              content: [{
                type: "text",
                text: `Error: Invalid key condition expression: "${keyCondition}"\n\nPlease ensure your KeyConditionExpression follows the correct syntax. For example: "UserId = :userId"\n\nCommon issues:\n- Make sure attribute names referenced in the condition are actual attributes in the table\n- Ensure expression attribute values match what's used in the condition\n- Check that partition key is used in the condition`
              }],
              isError: true
            };
          }
        }
        
        return handleAwsError(error);
      }
    }
  );

  // Prompt: DynamoDB Query Template
  server.prompt(
    "query-dynamodb",
    "Template for querying DynamoDB tables",
    {
      tableName: z.string(),
      queryType: z.enum(["get", "scan", "query"]),
      keyValue: z.string().optional().describe("Key object in JSON format"),
      keyCondition: z.string().optional(),
      expressionValues: z.string().optional().describe("Expression values in JSON format")
    },
    ({ tableName, queryType, keyValue, keyCondition, expressionValues }) => {
      // We'll use the JSON strings directly in the prompt
      // No need to parse them here as we're just creating a prompt text
      let promptText = "";
      
      switch (queryType) {
        case "get":
          promptText = `Please retrieve the item from the DynamoDB table "${tableName}" with the key ${keyValue}.`;
          break;
        
        case "scan":
          promptText = `Please scan the DynamoDB table "${tableName}" and show me the results.`;
          break;
          
        case "query":
          promptText = `Please query the DynamoDB table "${tableName}" with the key condition expression "${keyCondition}" and expression values ${expressionValues}.`;
          break;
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

  // Tool: List DynamoDB tables
  server.tool(
    "list-dynamodb-tables",
    "List all DynamoDB tables in your AWS account",
    {}, // No parameters needed
    async () => {
      try {
        const command = new ListTablesCommand({});
        const response = await dynamoClient.send(command);
        
        if (!response.TableNames || response.TableNames.length === 0) {
          return {
            content: [{
              type: "text",
              text: "No DynamoDB tables found in your AWS account. If you believe this is incorrect, please check your AWS credentials and region configuration."
            }]
          };
        }
        
        // Format the table list with more useful information
        const tablesList = response.TableNames.map((tableName) => {
          return `- ${tableName}`;
        }).join("\n");
        
        return {
          content: [{
            type: "text",
            text: `DynamoDB Tables in your AWS account:\n\n${tablesList}\n\nTotal tables: ${response.TableNames.length}`
          }]
        };
      } catch (error) {
        // Check for common DynamoDB access issues
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: dynamodb:ListTables")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'dynamodb:ListTables' permission added to its policy. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        return handleAwsError(error);
      }
    }
  );

  // Prompt for listing DynamoDB tables
  server.prompt(
    "view-dynamodb-tables",
    "Template for viewing DynamoDB tables",
    {},
    () => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text: `Please show me all the DynamoDB tables in my AWS account.`
        }
      }]
    })
  );
}
