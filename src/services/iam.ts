import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  IAMClient,
  ListRolesCommand,
  ListUsersCommand,
  ListPoliciesCommand,
  GetRoleCommand,
  GetUserCommand,
  GetPolicyCommand,
  GetPolicyVersionCommand,
  ListAttachedRolePoliciesCommand,
  ListAttachedUserPoliciesCommand
} from "@aws-sdk/client-iam";
import { getClientConfig } from "../utils/aws-config.js";
import { handleAwsError, formatAwsResponse } from "../utils/error-handler.js";

// Initialize IAM client
const iamClient = new IAMClient(getClientConfig());

// Schemas for IAM operations
const getRoleSchema = z.object({
  roleName: z.string().describe("The name of the IAM role")
});

const getUserSchema = z.object({
  userName: z.string().describe("The name of the IAM user")
});

const getPolicySchema = z.object({
  policyArn: z.string().describe("The ARN of the IAM policy")
});

const listAttachedPoliciesSchema = z.object({
  entityType: z.enum(["role", "user"]).describe("The type of entity (role or user)"),
  entityName: z.string().describe("The name of the role or user")
});

export async function iamModule(server: McpServer) {
  // Resource: List IAM roles
  server.resource(
    "iam-roles-list",
    "iam://roles",
    async (uri) => {
      try {
        const command = new ListRolesCommand({});
        const response = await iamClient.send(command);
        
        const rolesText = response.Roles?.map(role => {
          return `Name: ${role.RoleName}
ARN: ${role.Arn}
Description: ${role.Description || "No description"}
Created: ${role.CreateDate?.toISOString() || "Unknown"}
--------------------------`;
        }).join("\n") || "No IAM roles found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: rolesText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving IAM roles: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: List IAM users
  server.resource(
    "iam-users-list",
    "iam://users",
    async (uri) => {
      try {
        const command = new ListUsersCommand({});
        const response = await iamClient.send(command);
        
        const usersText = response.Users?.map(user => {
          return `Name: ${user.UserName}
ARN: ${user.Arn}
Created: ${user.CreateDate?.toISOString() || "Unknown"}
Last Used: ${user.PasswordLastUsed?.toISOString() || "Unknown"}
--------------------------`;
        }).join("\n") || "No IAM users found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: usersText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving IAM users: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: List IAM policies
  server.resource(
    "iam-policies-list",
    "iam://policies",
    async (uri) => {
      try {
        const command = new ListPoliciesCommand({
          Scope: "All"  // Include AWS managed policies and customer managed policies
        });
        
        const response = await iamClient.send(command);
        
        const policiesText = response.Policies?.map(policy => {
          return `Name: ${policy.PolicyName}
ARN: ${policy.Arn}
Description: ${policy.Description || "No description"}
Type: ${policy.Arn?.includes("aws-service-role") ? "Service Role Policy" : policy.Arn?.includes("aws:policy") ? "AWS Managed Policy" : "Customer Managed Policy"}
Created: ${policy.CreateDate?.toISOString() || "Unknown"}
Updated: ${policy.UpdateDate?.toISOString() || "Unknown"}
--------------------------`;
        }).join("\n") || "No IAM policies found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: policiesText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving IAM policies: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Get IAM role details
  server.resource(
    "iam-role-details",
    new ResourceTemplate("iam://role/{roleName}", { list: undefined }),
    async (uri, { roleName }) => {
      try {
        const command = new GetRoleCommand({
          RoleName: String(roleName)
        });
        
        const response = await iamClient.send(command);
        
        // Format the role details
        const details = formatAwsResponse(response.Role);
        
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
            text: `Error retrieving IAM role details: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Get IAM user details
  server.resource(
    "iam-user-details",
    new ResourceTemplate("iam://user/{userName}", { list: undefined }),
    async (uri, { userName }) => {
      try {
        const command = new GetUserCommand({
          UserName: String(userName)
        });
        
        const response = await iamClient.send(command);
        
        // Format the user details
        const details = formatAwsResponse(response.User);
        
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
            text: `Error retrieving IAM user details: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Tool: Get IAM role details and policies
  server.tool(
    "get-iam-role",
    "Get detailed information about an IAM role including its policies",
    getRoleSchema.shape,
    async ({ roleName }) => {
      try {
        // Get role details
        const roleCommand = new GetRoleCommand({
          RoleName: roleName
        });
        
        const roleResponse = await iamClient.send(roleCommand);
        
        if (!roleResponse.Role) {
          return {
            content: [{
              type: "text",
              text: `IAM role "${roleName}" not found.`
            }]
          };
        }
        
        // Get attached policies
        const policiesCommand = new ListAttachedRolePoliciesCommand({
          RoleName: roleName
        });
        
        const policiesResponse = await iamClient.send(policiesCommand);
        
        // Format the output
        let roleText = `Role Name: ${roleResponse.Role.RoleName}
ARN: ${roleResponse.Role.Arn}
Description: ${roleResponse.Role.Description || "No description"}
Created: ${roleResponse.Role.CreateDate?.toISOString()}
Path: ${roleResponse.Role.Path}
ID: ${roleResponse.Role.RoleId}
`;

        // Add trust policy
        if (roleResponse.Role.AssumeRolePolicyDocument) {
          try {
            const decodedPolicy = decodeURIComponent(roleResponse.Role.AssumeRolePolicyDocument);
            const trustPolicy = JSON.parse(decodedPolicy);
            roleText += `\nTrust Policy (AssumeRolePolicy):\n${JSON.stringify(trustPolicy, null, 2)}`;
          } catch (e) {
            roleText += `\nTrust Policy: Unable to parse or decode.`;
          }
        }
        
        // Add attached policies
        if (policiesResponse.AttachedPolicies && policiesResponse.AttachedPolicies.length > 0) {
          roleText += `\n\nAttached Policies:\n`;
          policiesResponse.AttachedPolicies.forEach(policy => {
            roleText += `- ${policy.PolicyName} (${policy.PolicyArn})\n`;
          });
        } else {
          roleText += `\n\nNo policies are attached to this role.`;
        }
        
        return {
          content: [{
            type: "text",
            text: roleText
          }]
        };
      } catch (error) {
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: iam:GetRole")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'iam:GetRole' and 'iam:ListAttachedRolePolicies' permissions added to its policy. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        
        return handleAwsError(error);
      }
    }
  );

  // Tool: Get IAM user details and policies
  server.tool(
    "get-iam-user",
    "Get detailed information about an IAM user including their policies",
    getUserSchema.shape,
    async ({ userName }) => {
      try {
        // Get user details
        const userCommand = new GetUserCommand({
          UserName: userName
        });
        
        const userResponse = await iamClient.send(userCommand);
        
        if (!userResponse.User) {
          return {
            content: [{
              type: "text",
              text: `IAM user "${userName}" not found.`
            }]
          };
        }
        
        // Get attached policies
        const policiesCommand = new ListAttachedUserPoliciesCommand({
          UserName: userName
        });
        
        const policiesResponse = await iamClient.send(policiesCommand);
        
        // Format the output
        let userText = `User Name: ${userResponse.User.UserName}
ARN: ${userResponse.User.Arn}
Created: ${userResponse.User.CreateDate?.toISOString()}
Last Used Password: ${userResponse.User.PasswordLastUsed?.toISOString() || "Never or Unknown"}
Path: ${userResponse.User.Path}
ID: ${userResponse.User.UserId}
`;
        
        // Add attached policies
        if (policiesResponse.AttachedPolicies && policiesResponse.AttachedPolicies.length > 0) {
          userText += `\nAttached Policies:\n`;
          policiesResponse.AttachedPolicies.forEach(policy => {
            userText += `- ${policy.PolicyName} (${policy.PolicyArn})\n`;
          });
        } else {
          userText += `\nNo policies are directly attached to this user.`;
        }
        
        return {
          content: [{
            type: "text",
            text: userText
          }]
        };
      } catch (error) {
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: iam:GetUser")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'iam:GetUser' and 'iam:ListAttachedUserPolicies' permissions added to its policy. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        
        return handleAwsError(error);
      }
    }
  );

  // Tool: Get IAM policy details
  server.tool(
    "get-iam-policy",
    "Get detailed information about an IAM policy including its content",
    getPolicySchema.shape,
    async ({ policyArn }) => {
      try {
        // Get policy details
        const policyCommand = new GetPolicyCommand({
          PolicyArn: policyArn
        });
        
        const policyResponse = await iamClient.send(policyCommand);
        
        if (!policyResponse.Policy) {
          return {
            content: [{
              type: "text",
              text: `IAM policy with ARN "${policyArn}" not found.`
            }]
          };
        }
        
        // Get the default version of the policy to get the content
        const versionCommand = new GetPolicyVersionCommand({
          PolicyArn: policyArn,
          VersionId: policyResponse.Policy.DefaultVersionId
        });
        
        const versionResponse = await iamClient.send(versionCommand);
        
        // Format the output
        let policyText = `Policy Name: ${policyResponse.Policy.PolicyName}
ARN: ${policyResponse.Policy.Arn}
Description: ${policyResponse.Policy.Description || "No description"}
Created: ${policyResponse.Policy.CreateDate?.toISOString()}
Updated: ${policyResponse.Policy.UpdateDate?.toISOString()}
Default Version: ${policyResponse.Policy.DefaultVersionId}
Type: ${policyResponse.Policy.Arn?.includes("aws-service-role") ? "Service Role Policy" : policyResponse.Policy.Arn?.includes("aws:policy") ? "AWS Managed Policy" : "Customer Managed Policy"}
`;
        
        // Add policy document
        if (versionResponse.PolicyVersion?.Document) {
          try {
            const decodedPolicy = decodeURIComponent(versionResponse.PolicyVersion.Document);
            const policyDocument = JSON.parse(decodedPolicy);
            policyText += `\nPolicy Document:\n${JSON.stringify(policyDocument, null, 2)}`;
          } catch (e) {
            policyText += `\nPolicy Document: Unable to parse or decode.`;
          }
        } else {
          policyText += `\nPolicy Document: Not available.`;
        }
        
        return {
          content: [{
            type: "text",
            text: policyText
          }]
        };
      } catch (error) {
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: iam:GetPolicy")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'iam:GetPolicy' and 'iam:GetPolicyVersion' permissions added to its policy. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        
        return handleAwsError(error);
      }
    }
  );

  // Tool: List all IAM roles in your AWS account
  server.tool(
    "list-iam-roles",
    "List all IAM roles in your AWS account",
    {}, // No parameters needed
    async () => {
      try {
        const command = new ListRolesCommand({});
        const response = await iamClient.send(command);
        
        if (!response.Roles || response.Roles.length === 0) {
          return {
            content: [{
              type: "text",
              text: "No IAM roles found in your AWS account. If you believe this is incorrect, please check your AWS credentials and permissions."
            }]
          };
        }
        
        // Format the roles with detailed information
        const rolesList = response.Roles.map(role => {
          return `- ${role.RoleName} (${role.RoleId})
  ARN: ${role.Arn}
  Description: ${role.Description || "No description"}
  Created: ${role.CreateDate?.toISOString() || "Unknown"}`;
        }).join('\n\n');
        
        return {
          content: [{
            type: "text",
            text: `IAM Roles in your AWS account:\n\n${rolesList}\n\nTotal roles: ${response.Roles.length}`
          }]
        };
      } catch (error) {
        // Check for common IAM access issues
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: iam:ListRoles")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'iam:ListRoles' permission added to its policy. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        
        return handleAwsError(error);
      }
    }
  );

  // Tool: List all IAM policies in your AWS account
  server.tool(
    "list-iam-policies",
    "List all IAM policies in your AWS account",
    {
      scope: z.enum(["All", "AWS", "Local"]).default("All").describe("The scope of the policies to list")
    },
    async ({ scope }) => {
      try {
        const command = new ListPoliciesCommand({
          Scope: scope
        });
        
        const response = await iamClient.send(command);
        
        if (!response.Policies || response.Policies.length === 0) {
          return {
            content: [{
              type: "text",
              text: `No IAM policies found in your AWS account with scope '${scope}'. If you believe this is incorrect, please check your AWS credentials and permissions.`
            }]
          };
        }
        
        // Format the policies with detailed information
        const policiesList = response.Policies.map(policy => {
          return `- ${policy.PolicyName} (${policy.PolicyId})
  ARN: ${policy.Arn}
  Description: ${policy.Description || "No description"}
  Type: ${policy.Arn?.includes("aws-service-role") ? "Service Role Policy" : policy.Arn?.includes("aws:policy") ? "AWS Managed Policy" : "Customer Managed Policy"}
  Created: ${policy.CreateDate?.toISOString() || "Unknown"}`;
        }).join('\n\n');
        
        return {
          content: [{
            type: "text",
            text: `IAM Policies in your AWS account (scope: ${scope}):\n\n${policiesList}\n\nTotal policies: ${response.Policies.length}`
          }]
        };
      } catch (error) {
        // Check for common IAM access issues
        if (error instanceof Error) {
          const errorMessage = error.message;
          if (errorMessage.includes("is not authorized to perform: iam:ListPolicies")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'iam:ListPolicies' permission added to its policy. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
        }
        
        return handleAwsError(error);
      }
    }
  );

  // Prompt: View IAM roles and policies
  server.prompt(
    "view-iam-information",
    "Template for viewing IAM information",
    {
      viewType: z.enum(["roles", "users", "policies", "roleDetail", "userDetail", "policyDetail"]),
      name: z.string().optional(),
      arn: z.string().optional()
    },
    ({ viewType, name, arn }) => {
      let promptText = "";
      
      switch (viewType) {
        case "roles":
          promptText = "Please list all IAM roles in my AWS account.";
          break;
        
        case "users":
          promptText = "Please list all IAM users in my AWS account.";
          break;
        
        case "policies":
          promptText = "Please list all IAM policies in my AWS account.";
          break;
        
        case "roleDetail":
          promptText = `Please show me the details for IAM role "${name}".`;
          break;
        
        case "userDetail":
          promptText = `Please show me the details for IAM user "${name}".`;
          break;
        
        case "policyDetail":
          promptText = `Please show me the policy document for IAM policy with ARN "${arn}".`;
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
}
