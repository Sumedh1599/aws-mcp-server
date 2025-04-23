import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  S3Client,
  ListBucketsCommand,
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand
} from "@aws-sdk/client-s3";
import { getClientConfig } from "../utils/aws-config.js";
import { handleAwsError, formatAwsResponse } from "../utils/error-handler.js";

// Initialize S3 client
const s3Client = new S3Client(getClientConfig());

// Schemas for S3 operations
const downloadObjectSchema = z.object({
  bucket: z.string().describe("The S3 bucket name"),
  key: z.string().describe("The S3 object key (path to the file)")
});

const uploadObjectSchema = z.object({
  bucket: z.string().describe("The S3 bucket name"),
  key: z.string().describe("The S3 object key (path to the file)"),
  content: z.string().describe("Content to upload as a string"),
  contentType: z.string().optional().describe("MIME type of the content")
});

const deleteObjectSchema = z.object({
  bucket: z.string().describe("The S3 bucket name"),
  key: z.string().describe("The S3 object key (path to the file)")
});

export async function s3Module(server: McpServer) {
  // Resource: List all S3 buckets
  server.resource(
    "s3-buckets-list",
    "s3://buckets",
    async (uri) => {
      try {
        const command = new ListBucketsCommand({});
        const response = await s3Client.send(command);
        
        const bucketsText = response.Buckets?.map(bucket => {
          return `Name: ${bucket.Name}
Created: ${bucket.CreationDate?.toISOString()}
--------------------------`;
        }).join("\n") || "No S3 buckets found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: bucketsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving S3 buckets: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: List objects in a bucket
  server.resource(
    "s3-bucket-objects",
    new ResourceTemplate("s3://{bucket}", { list: undefined }),
    async (uri, { bucket }) => {
      try {
        const command = new ListObjectsV2Command({
          Bucket: String(bucket)
        });
        
        const response = await s3Client.send(command);
        
        const objectsText = response.Contents?.map(object => {
          return `Key: ${object.Key}
Size: ${object.Size} bytes
Last Modified: ${object.LastModified?.toISOString()}
Storage Class: ${object.StorageClass}
--------------------------`;
        }).join("\n") || "No objects found in bucket";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: objectsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving S3 bucket objects: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Get S3 object by key
  server.resource(
    "s3-object-content",
    new ResourceTemplate("s3://{bucket}/{key+}", { list: undefined }),
    async (uri, { bucket, key }) => {
      try {
        const command = new GetObjectCommand({
          Bucket: String(bucket),
          Key: String(key)
        });
        
        const response = await s3Client.send(command);
        
        // Read the object content
        const chunks = [];
        for await (const chunk of response.Body as any) {
          chunks.push(chunk);
        }
        
        const content = Buffer.concat(chunks).toString('utf-8');
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: response.ContentType || "application/octet-stream",
            text: content
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving S3 object: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Tool: Download object from S3
  server.tool(
    "download-s3-object",
    "Download an object from an S3 bucket",
    downloadObjectSchema.shape,
    async ({ bucket, key }) => {
      try {
        const command = new GetObjectCommand({
          Bucket: String(bucket),
          Key: String(key)
        });
        
        const response = await s3Client.send(command);
        
        // Read the object content
        const chunks = [];
        for await (const chunk of response.Body as any) {
          chunks.push(chunk);
        }
        
        const content = Buffer.concat(chunks).toString('utf-8');
        
        return {
          content: [{
            type: "text",
            text: `Content of ${key} from bucket ${bucket}:\n\n${content}`
          }]
        };
      } catch (error) {
        return handleAwsError(error);
      }
    }
  );

  // Tool: Upload object to S3
  server.tool(
    "upload-s3-object",
    "Upload content to an S3 bucket",
    uploadObjectSchema.shape,
    async ({ bucket, key, content, contentType }) => {
      try {
        const command = new PutObjectCommand({
          Bucket: String(bucket),
          Key: String(key),
          Body: content,
          ContentType: contentType || "text/plain"
        });
        
        await s3Client.send(command);
        
        return {
          content: [{
            type: "text",
            text: `Successfully uploaded content to s3://${bucket}/${key}`
          }]
        };
      } catch (error) {
        return handleAwsError(error);
      }
    }
  );

  // Tool: Delete object from S3
  server.tool(
    "delete-s3-object",
    "Delete an object from an S3 bucket",
    deleteObjectSchema.shape,
    async ({ bucket, key }) => {
      try {
        const command = new DeleteObjectCommand({
          Bucket: String(bucket),
          Key: String(key)
        });
        
        await s3Client.send(command);
        
        return {
          content: [{
            type: "text",
            text: `Successfully deleted s3://${bucket}/${key}`
          }]
        };
      } catch (error) {
        return handleAwsError(error);
      }
    }
  );

  // Tool: List S3 buckets
  server.tool(
    "list-s3-buckets",
    "List all S3 buckets in your AWS account",
    {}, // No parameters needed
    async () => {
      try {
        const command = new ListBucketsCommand({});
        const response = await s3Client.send(command);
        
        if (!response.Buckets || response.Buckets.length === 0) {
          return {
            content: [{
              type: "text",
              text: "No S3 buckets found in your AWS account. If you believe this is incorrect, please check your AWS credentials and region configuration."
            }]
          };
        }
        
        // Format the bucket list with detailed information
        const bucketsList = response.Buckets.map(bucket => {
          return `- ${bucket.Name} (Created: ${bucket.CreationDate?.toISOString() || 'Unknown'})`;
        }).join('\n');
        
        return {
          content: [{
            type: "text",
            text: `S3 Buckets in your AWS account:\n\n${bucketsList}\n\nTotal buckets: ${response.Buckets.length}`
          }]
        };
      } catch (error) {
        // Check for common S3 access issues
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: s3:ListAllMyBuckets")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 's3:ListAllMyBuckets' permission added to its policy. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        return handleAwsError(error);
      }
    }
  );

  // Prompt: S3 Object Management
  server.prompt(
    "manage-s3-object",
    "Template for managing S3 objects",
    { 
      bucket: z.string(),
      key: z.string(),
      action: z.enum(["download", "upload", "delete"]),
      content: z.string().optional()
    },
    ({ bucket, key, action, content }) => {
      let promptText = "";
      
      switch (action) {
        case "download":
          promptText = `Please download the object "${key}" from the S3 bucket "${bucket}".`;
          break;
        
        case "upload":
          promptText = `Please upload the following content to the S3 bucket "${bucket}" with the key "${key}":\n\n${content || ""}`;
          break;
          
        case "delete":
          promptText = `Please delete the object "${key}" from the S3 bucket "${bucket}".`;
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

  // Prompt for listing S3 buckets
  server.prompt(
    "view-s3-buckets",
    "Template for viewing S3 buckets",
    {},
    () => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text: `Please list all the S3 buckets in my AWS account.`
        }
      }]
    })
  );
}
