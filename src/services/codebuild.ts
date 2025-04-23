import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  CodeBuildClient,
  ListProjectsCommand,
  BatchGetProjectsCommand,
  StartBuildCommand,
  BatchGetBuildsCommand,
  ListBuildsForProjectCommand
} from "@aws-sdk/client-codebuild";
import { getClientConfig } from "../utils/aws-config.js";
import { handleAwsError, formatAwsResponse } from "../utils/error-handler.js";

// Initialize CodeBuild client
const codebuildClient = new CodeBuildClient(getClientConfig());

// Schemas for CodeBuild operations
const startBuildSchema = z.object({
  projectName: z.string().describe("The CodeBuild project name"),
  sourceVersion: z.string().optional().describe("The source version (e.g., commit ID, branch, or tag)"),
  environmentVariablesString: z.string().optional().describe("Environment variables to set for the build in JSON format")
});

const getBuildSchema = z.object({
  buildId: z.string().describe("The ID of the build")
});

const listBuildsSchema = z.object({
  projectName: z.string().describe("The CodeBuild project name"),
  maxResults: z.number().optional().describe("Maximum number of builds to list")
});

export async function codebuildModule(server: McpServer) {
  // Resource: List CodeBuild projects
  server.resource(
    "codebuild-projects-list",
    "codebuild://projects",
    async (uri) => {
      try {
        const command = new ListProjectsCommand({});
        const response = await codebuildClient.send(command);
        
        // If no projects, return early
        if (!response.projects || response.projects.length === 0) {
          return {
            contents: [{
              uri: uri.href,
              mimeType: "text/plain",
              text: "No CodeBuild projects found."
            }]
          };
        }
        
        // Get detailed project information
        const batchGetCommand = new BatchGetProjectsCommand({
          names: response.projects
        });
        
        const projectsResponse = await codebuildClient.send(batchGetCommand);
        
        const projectsText = projectsResponse.projects?.map(project => {
          return `Name: ${project.name}
Description: ${project.description || "No description"}
Source Type: ${project.source?.type || "Unknown"}
Environment: ${project.environment?.type || "Unknown"} (${project.environment?.image || "Unknown image"})
Service Role: ${project.serviceRole || "Unknown"}
Timeout: ${project.timeoutInMinutes || "Default"} minutes
--------------------------`;
        }).join("\n") || "No CodeBuild projects found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: projectsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving CodeBuild projects: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Get CodeBuild project details
  server.resource(
    "codebuild-project-details",
    new ResourceTemplate("codebuild://project/{projectName}", { list: undefined }),
    async (uri, { projectName }) => {
      try {
        const command = new BatchGetProjectsCommand({
          names: [String(projectName)]
        });
        
        const response = await codebuildClient.send(command);
        
        if (!response.projects || response.projects.length === 0) {
          return {
            contents: [{
              uri: uri.href,
              mimeType: "text/plain",
              text: `No project found with name "${projectName}".`
            }]
          };
        }
        
        // Format the project details
        const details = formatAwsResponse(response.projects[0]);
        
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
            text: `Error retrieving CodeBuild project details: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: List builds for a project
  server.resource(
    "codebuild-project-builds",
    new ResourceTemplate("codebuild://project/{projectName}/builds", { list: undefined }),
    async (uri, { projectName }) => {
      try {
        const command = new ListBuildsForProjectCommand({
          projectName: String(projectName),
          sortOrder: "DESCENDING"
        });
        
        const response = await codebuildClient.send(command);
        
        if (!response.ids || response.ids.length === 0) {
          return {
            contents: [{
              uri: uri.href,
              mimeType: "text/plain",
              text: `No builds found for project "${projectName}".`
            }]
          };
        }
        
        // Get detailed build information
        const batchGetCommand = new BatchGetBuildsCommand({
          ids: response.ids.slice(0, 10) // Limit to 10 builds for performance
        });
        
        const buildsResponse = await codebuildClient.send(batchGetCommand);
        
        const buildsText = buildsResponse.builds?.map(build => {
          return `Build ID: ${build.id}
Project: ${build.projectName}
Status: ${build.buildStatus}
Start Time: ${build.startTime?.toISOString() || "N/A"}
End Time: ${build.endTime?.toISOString() || "N/A"}
Source Version: ${build.sourceVersion || "N/A"}
--------------------------`;
        }).join("\n") || `No builds found for project "${projectName}".`;
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: buildsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving builds for project "${projectName}": ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Get build details
  server.resource(
    "codebuild-build-details",
    new ResourceTemplate("codebuild://build/{buildId}", { list: undefined }),
    async (uri, { buildId }) => {
      try {
        const command = new BatchGetBuildsCommand({
          ids: [String(buildId)]
        });
        
        const response = await codebuildClient.send(command);
        
        if (!response.builds || response.builds.length === 0) {
          return {
            contents: [{
              uri: uri.href,
              mimeType: "text/plain",
              text: `No build found with ID "${buildId}".`
            }]
          };
        }
        
        // Format the build details
        const build = response.builds[0];
        let buildDetails = `Build ID: ${build.id}
Project: ${build.projectName}
Status: ${build.buildStatus}
Start Time: ${build.startTime?.toISOString() || "N/A"}
End Time: ${build.endTime?.toISOString() || "N/A"}
Duration: ${build.endTime && build.startTime ? 
           Math.round((build.endTime.getTime() - build.startTime.getTime()) / 1000) + " seconds" : 
           "N/A"}
Source: ${build.source?.type || "Unknown"} (${build.sourceVersion || "Unknown version"})
Environment: ${build.environment?.type || "Unknown"} (${build.environment?.image || "Unknown image"})
Initiator: ${build.initiator || "Unknown"}
Logs: ${build.logs?.deepLink || "No logs URL available"}

Build Phases:
${build.phases?.map(phase => {
  return `- ${phase.phaseType}: ${phase.phaseStatus || "In Progress"}
  Start: ${phase.startTime?.toISOString() || "N/A"}
  End: ${phase.endTime?.toISOString() || "N/A"}
  Duration: ${phase.durationInSeconds ? phase.durationInSeconds + " seconds" : "N/A"}
  ${phase.contexts?.map(context => `  Context: ${context.message || "No message"}`).join("\n  ") || ""}`;
}).join("\n") || "No phase information available"}`;
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: buildDetails
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving build details: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Tool: Start a build
  server.tool(
    "start-codebuild",
    "Start a new CodeBuild project build",
    startBuildSchema.shape,
    async ({ projectName, sourceVersion, environmentVariablesString }) => {
      try {
        const command = new StartBuildCommand({
          projectName: String(projectName),
          sourceVersion,
          environmentVariablesOverride: environmentVariablesString ? 
            JSON.parse(environmentVariablesString).map((env: { name: string; value: string; type?: string }) => ({
              name: env.name,
              value: env.value,
              type: env.type || "PLAINTEXT"
            })) : undefined
        });
        
        const response = await codebuildClient.send(command);
        
        if (!response.build) {
          return {
            content: [{
              type: "text",
              text: `Build for project "${projectName}" started, but no build information returned.`
            }]
          };
        }
        
        const build = response.build;
        return {
          content: [{
            type: "text",
            text: `Successfully started build for project "${projectName}".\n\nBuild ID: ${build.id}\nStatus: ${build.buildStatus}\nStart Time: ${build.startTime?.toISOString()}\n\nYou can view build details using the build ID.`
          }]
        };
      } catch (error) {
        return handleAwsError(error);
      }
    }
  );

  // Tool: Get build details
  server.tool(
    "get-build-details",
    "Get details of a CodeBuild build",
    getBuildSchema.shape,
    async ({ buildId }) => {
      try {
        const command = new BatchGetBuildsCommand({
          ids: [String(buildId)]
        });
        
        const response = await codebuildClient.send(command);
        
        if (!response.builds || response.builds.length === 0) {
          return {
            content: [{
              type: "text",
              text: `No build found with ID "${buildId}".`
            }]
          };
        }
        
        const build = response.builds[0];
        let buildDetails = `Build ID: ${build.id}
Project: ${build.projectName}
Status: ${build.buildStatus}
Start Time: ${build.startTime?.toISOString() || "N/A"}
End Time: ${build.endTime?.toISOString() || "N/A"}
Duration: ${build.endTime && build.startTime ? 
           Math.round((build.endTime.getTime() - build.startTime.getTime()) / 1000) + " seconds" : 
           "N/A"}
Source: ${build.source?.type || "Unknown"} (${build.sourceVersion || "Unknown version"})
Environment: ${build.environment?.type || "Unknown"} (${build.environment?.image || "Unknown image"})
Initiator: ${build.initiator || "Unknown"}
Logs: ${build.logs?.deepLink || "No logs URL available"}

Build Phases:
${build.phases?.map(phase => {
  return `- ${phase.phaseType}: ${phase.phaseStatus || "In Progress"}
  Start: ${phase.startTime?.toISOString() || "N/A"}
  End: ${phase.endTime?.toISOString() || "N/A"}
  Duration: ${phase.durationInSeconds ? phase.durationInSeconds + " seconds" : "N/A"}
  ${phase.contexts?.map(context => `  Context: ${context.message || "No message"}`).join("\n  ") || ""}`;
}).join("\n") || "No phase information available"}`;
        
        return {
          content: [{
            type: "text",
            text: buildDetails
          }]
        };
      } catch (error) {
        return handleAwsError(error);
      }
    }
  );

  // Tool: List builds for a project
  server.tool(
    "list-project-builds",
    "List recent builds for a CodeBuild project",
    listBuildsSchema.shape,
    async ({ projectName, maxResults }) => {
      try {
        const command = new ListBuildsForProjectCommand({
          projectName: String(projectName),
          sortOrder: "DESCENDING",
          nextToken: undefined // Replace maxResults with correct parameter
        });
        
        const response = await codebuildClient.send(command);
        
        if (!response.ids || response.ids.length === 0) {
          return {
            content: [{
              type: "text",
              text: `No builds found for project "${projectName}".`
            }]
          };
        }
        
        // Get detailed build information
        const batchGetCommand = new BatchGetBuildsCommand({
          ids: response.ids
        });
        
        const buildsResponse = await codebuildClient.send(batchGetCommand);
        
        const buildsText = buildsResponse.builds?.map(build => {
          return `Build ID: ${build.id}
Status: ${build.buildStatus}
Start Time: ${build.startTime?.toISOString() || "N/A"}
End Time: ${build.endTime?.toISOString() || "N/A"}
Source Version: ${build.sourceVersion || "N/A"}
--------------------------`;
        }).join("\n") || `No builds found for project "${projectName}".`;
        
        return {
          content: [{
            type: "text",
            text: `Builds for project "${projectName}":\n\n${buildsText}`
          }]
        };
      } catch (error) {
        return handleAwsError(error);
      }
    }
  );

  // Prompt: Start Build Template
  server.prompt(
    "start-build",
    "Template for starting a CodeBuild build",
    {
      projectName: z.string(),
      sourceVersion: z.string().optional(),
      environmentVariablesString: z.string().optional()
    },
    ({ projectName, sourceVersion, environmentVariablesString }) => {
      let promptText = `Please start a new build for the CodeBuild project "${projectName}"`;
      
      if (sourceVersion) {
        promptText += ` using source version "${sourceVersion}"`;
      }
      
      if (environmentVariablesString) {
        try {
          const parsedEnvVars = JSON.parse(environmentVariablesString);
          if (parsedEnvVars && parsedEnvVars.length > 0) {
            promptText += " with the following environment variables:\n";
            parsedEnvVars.forEach((env: { name: string; value: string }) => {
              promptText += `- ${env.name}: ${env.value}\n`;
            });
          }
        } catch (error) {
          // If JSON parsing fails, just include the raw string
          promptText += ` with environment variables: ${environmentVariablesString}`;
        }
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

  // Prompt: View Build Status Template
  server.prompt(
    "check-build-status",
    "Template for checking the status of a CodeBuild build",
    {
      buildId: z.string().optional(),
      projectName: z.string().optional()
    },
    ({ buildId, projectName }) => {
      let promptText = "";
      
      if (buildId) {
        promptText = `Please check the status of the CodeBuild build with ID "${buildId}".`;
      } else if (projectName) {
        promptText = `Please list the recent builds for the CodeBuild project "${projectName}".`;
      } else {
        promptText = "Please list all available CodeBuild projects and their recent builds.";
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
