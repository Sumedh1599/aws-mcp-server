import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  CostExplorerClient,
  GetCostAndUsageCommand,
  GetCostForecastCommand,
  GetReservationUtilizationCommand,
  GetDimensionValuesCommand,
  GroupDefinition,
  GroupDefinitionType
} from "@aws-sdk/client-cost-explorer";
import { getClientConfig } from "../utils/aws-config.js";
import { handleAwsError, formatAwsResponse } from "../utils/error-handler.js";

// Initialize Cost Explorer client
const costExplorerClient = new CostExplorerClient(getClientConfig());

// Schemas for Cost Explorer operations
const getCostAndUsageSchema = z.object({
  startDate: z.string().describe("The start date for the cost data (YYYY-MM-DD)"),
  endDate: z.string().describe("The end date for the cost data (YYYY-MM-DD)"),
  granularity: z.enum(["DAILY", "MONTHLY"]).default("MONTHLY").describe("The granularity of the cost data"),
  metrics: z.string().optional().describe("Comma-separated list of metrics (e.g., 'BlendedCost,UnblendedCost')"),
  groupBy: z.string().optional().describe("Dimension to group by (e.g., 'SERVICE', 'LINKED_ACCOUNT')")
});

const getCostForecastSchema = z.object({
  startDate: z.string().describe("The start date for the forecast (YYYY-MM-DD)"),
  endDate: z.string().describe("The end date for the forecast (YYYY-MM-DD)"),
  metric: z.enum(["BLENDED_COST", "UNBLENDED_COST", "AMORTIZED_COST", "NET_UNBLENDED_COST", "NET_AMORTIZED_COST"]).default("BLENDED_COST").describe("The metric to forecast"),
  granularity: z.enum(["DAILY", "MONTHLY"]).default("MONTHLY").describe("The granularity of the forecast data")
});

const getDimensionValuesSchema = z.object({
  dimension: z.enum([
    "AZ", "INSTANCE_TYPE", "LINKED_ACCOUNT", "OPERATION", "PURCHASE_TYPE", 
    "REGION", "SERVICE", "USAGE_TYPE", "PLATFORM", "TENANCY", "RECORD_TYPE", 
    "LEGAL_ENTITY_NAME", "DEPLOYMENT_OPTION", "DATABASE_ENGINE", "CACHE_ENGINE", 
    "INSTANCE_TYPE_FAMILY", "BILLING_ENTITY", "RESERVATION_ID", "SAVINGS_PLANS_TYPE", 
    "SAVINGS_PLAN_ARN", "OPERATING_SYSTEM"
  ]).describe("The dimension to get values for"),
  timeStart: z.string().describe("The start date for dimension values (YYYY-MM-DD)"),
  timeEnd: z.string().describe("The end date for dimension values (YYYY-MM-DD)")
});

export async function billingModule(server: McpServer) {
  // Resource: Get AWS cost overview
  server.resource(
    "billing-cost-overview",
    new ResourceTemplate("billing://costs?start={startDate}&end={endDate}&granularity={granularity}", { list: undefined }),
    async (uri, { startDate, endDate, granularity }) => {
      try {
        const command = new GetCostAndUsageCommand({
          TimePeriod: {
            Start: String(startDate),
            End: String(endDate)
          },
          Granularity: String(granularity) as "DAILY" | "MONTHLY",
          Metrics: ["BlendedCost", "UnblendedCost"]
        });
        
        const response = await costExplorerClient.send(command);
        
        // Format the cost data for easy reading
        const costsText = response.ResultsByTime?.map(result => {
          const period = result.TimePeriod;
          const blendedCost = result.Total?.BlendedCost;
          const unblendedCost = result.Total?.UnblendedCost;
          
          return `Period: ${period?.Start} to ${period?.End}
Blended Cost: ${blendedCost?.Unit} ${blendedCost?.Amount}
Unblended Cost: ${unblendedCost?.Unit} ${unblendedCost?.Amount}
--------------------------`;
        }).join("\n") || "No cost data available for the specified period";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: costsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving AWS cost data: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Get service costs
  server.resource(
    "billing-service-costs",
    new ResourceTemplate("billing://services?start={startDate}&end={endDate}", { list: undefined }),
    async (uri, { startDate, endDate }) => {
      try {
        const command = new GetCostAndUsageCommand({
          TimePeriod: {
            Start: String(startDate),
            End: String(endDate)
          },
          Granularity: "MONTHLY",
          Metrics: ["BlendedCost"],
          GroupBy: [
            {
              Type: "DIMENSION" as GroupDefinitionType,
              Key: "SERVICE"
            }
          ]
        });
        
        const response = await costExplorerClient.send(command);
        
        // Format the service costs data
        const serviceCostsText = response.ResultsByTime?.map(result => {
          const period = result.TimePeriod;
          const periodHeader = `Period: ${period?.Start} to ${period?.End}\n`;
          
          const servicesText = result.Groups?.map(group => {
            const serviceName = group.Keys?.[0] || "Unknown Service";
            const cost = group.Metrics?.BlendedCost;
            return `${serviceName}: ${cost?.Unit} ${cost?.Amount}`;
          }).join("\n") || "No service cost data available";
          
          return `${periodHeader}${servicesText}\n--------------------------`;
        }).join("\n") || "No service cost data available for the specified period";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: serviceCostsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving AWS service cost data: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Tool: Get cost and usage data
  server.tool(
    "get-aws-cost-usage",
    "Get detailed AWS cost and usage data for a time period",
    getCostAndUsageSchema.shape,
    async ({ startDate, endDate, granularity, metrics, groupBy }) => {
      try {
        // Parse metrics and groupBy if provided
        const metricsList = metrics ? metrics.split(",").map(m => m.trim()) : ["BlendedCost"];
        
        let groupByConfig: GroupDefinition[] | undefined;
        
        if (groupBy) {
          groupByConfig = [
            {
              Type: "DIMENSION" as GroupDefinitionType,
              Key: groupBy.trim()
            }
          ];
        }
        
        const command = new GetCostAndUsageCommand({
          TimePeriod: {
            Start: startDate,
            End: endDate
          },
          Granularity: granularity,
          Metrics: metricsList,
          GroupBy: groupByConfig
        });
        
        const response = await costExplorerClient.send(command);
        
        // Format the response in a readable way
        let formattedResponse = "";
        
        if (response.ResultsByTime && response.ResultsByTime.length > 0) {
          formattedResponse = response.ResultsByTime.map(result => {
            const period = `Period: ${result.TimePeriod?.Start} to ${result.TimePeriod?.End}`;
            
            if (result.Groups && result.Groups.length > 0) {
              // Format grouped results
              const groupedData = result.Groups.map(group => {
                const keys = group.Keys?.join(", ") || "Unknown";
                const metricsData = Object.entries(group.Metrics || {}).map(([metricName, metricData]) => {
                  return `${metricName}: ${metricData.Unit} ${metricData.Amount}`;
                }).join("\n  ");
                
                return `Group: ${keys}\n  ${metricsData}`;
              }).join("\n");
              
              return `${period}\n${groupedData}`;
            } else {
              // Format ungrouped results (totals)
              const totalsData = Object.entries(result.Total || {}).map(([metricName, metricData]) => {
                return `${metricName}: ${metricData.Unit} ${metricData.Amount}`;
              }).join("\n");
              
              return `${period}\n${totalsData}`;
            }
          }).join("\n\n");
        } else {
          formattedResponse = "No cost data available for the specified period and filters.";
        }
        
        return {
          content: [{
            type: "text",
            text: `AWS Cost and Usage Data (${startDate} to ${endDate}, ${granularity} granularity):\n\n${formattedResponse}`
          }]
        };
      } catch (error) {
        // Handle common AWS Cost Explorer errors with better messages
        if (error instanceof Error) {
          const errorMessage = error.message;
          
          if (errorMessage.includes("is not authorized to perform: ce:GetCostAndUsage")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nTo fix this permission issue, the IAM role used by this service needs the 'ce:GetCostAndUsage' permission added to its policy. Please update the IAM policy attached to this service.`
              }],
              isError: true
            };
          }
          
          if (errorMessage.includes("You are not authorized to use this service")) {
            return {
              content: [{
                type: "text",
                text: `Error: ${errorMessage}\n\nYou need to enable the AWS Cost Explorer service before you can use it. You can enable it in the AWS Billing console. Note that there might be a 24-hour delay before the data becomes available after enabling the service.`
              }],
              isError: true
            };
          }
        }
        
        return handleAwsError(error);
      }
    }
  );

  // Tool: Get cost forecast
  server.tool(
    "get-aws-cost-forecast",
    "Get a forecast of AWS costs for a future time period",
    getCostForecastSchema.shape,
    async ({ startDate, endDate, metric, granularity }) => {
      try {
        const command = new GetCostForecastCommand({
          TimePeriod: {
            Start: startDate,
            End: endDate
          },
          Metric: metric,
          Granularity: granularity
        });
        
        const response = await costExplorerClient.send(command);
        
        // Format the forecast data
        let formattedResponse = "";
        
        if (response.Total && response.Total.Amount) {
          formattedResponse = `Total Forecasted ${metric}:\n${response.Total.Unit} ${response.Total.Amount}\n\n`;
          
          if (response.ForecastResultsByTime && response.ForecastResultsByTime.length > 0) {
            formattedResponse += "Forecast by Time Period:\n";
            formattedResponse += response.ForecastResultsByTime.map(result => {
              return `Period: ${result.TimePeriod?.Start} to ${result.TimePeriod?.End}\n${metric}: ${result.MeanValue} ${response.Total?.Unit}`;
            }).join("\n\n");
          }
        } else {
          formattedResponse = "No forecast data available for the specified period.";
        }
        
        return {
          content: [{
            type: "text",
            text: `AWS Cost Forecast (${startDate} to ${endDate}, ${granularity} granularity):\n\n${formattedResponse}`
          }]
        };
      } catch (error) {
        if (error instanceof Error && error.message.includes("is not authorized to perform: ce:GetCostForecast")) {
          return {
            content: [{
              type: "text",
              text: `Error: ${error.message}\n\nTo fix this permission issue, the IAM role used by this service needs the 'ce:GetCostForecast' permission added to its policy. Please update the IAM policy attached to this service.`
            }],
            isError: true
          };
        }
        
        return handleAwsError(error);
      }
    }
  );

  // Tool: Get dimension values
  server.tool(
    "get-billing-dimensions",
    "Get values for a specific billing dimension (e.g., services, regions)",
    getDimensionValuesSchema.shape,
    async ({ dimension, timeStart, timeEnd }) => {
      try {
        const command = new GetDimensionValuesCommand({
          TimePeriod: {
            Start: timeStart,
            End: timeEnd
          },
          Dimension: dimension
        });
        
        const response = await costExplorerClient.send(command);
        
        if (!response.DimensionValues || response.DimensionValues.length === 0) {
          return {
            content: [{
              type: "text",
              text: `No ${dimension} values found for the specified time period.`
            }]
          };
        }
        
        // Format the dimension values
        const valuesList = response.DimensionValues.map(value => {
          return `- ${value.Value || "N/A"}${value.Attributes ? ` (${Object.entries(value.Attributes).map(([k, v]) => `${k}: ${v}`).join(", ")})` : ""}`;
        }).join("\n");
        
        return {
          content: [{
            type: "text",
            text: `${dimension} values for period ${timeStart} to ${timeEnd}:\n\n${valuesList}\n\nTotal values: ${response.DimensionValues.length}`
          }]
        };
      } catch (error) {
        if (error instanceof Error && error.message.includes("is not authorized to perform: ce:GetDimensionValues")) {
          return {
            content: [{
              type: "text",
              text: `Error: ${error.message}\n\nTo fix this permission issue, the IAM role used by this service needs the 'ce:GetDimensionValues' permission added to its policy. Please update the IAM policy attached to this service.`
            }],
            isError: true
          };
        }
        
        return handleAwsError(error);
      }
    }
  );

  // Prompt: AWS Cost Analysis Template
  server.prompt(
    "analyze-aws-costs",
    "Template for analyzing AWS costs",
    {
      timeFrame: z.enum(["last-month", "last-3-months", "last-6-months", "last-year", "custom"]),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      groupBy: z.enum(["service", "region", "account", "none"]).optional()
    },
    ({ timeFrame, startDate, endDate, groupBy }) => {
      let today = new Date();
      let startDate2: Date;
      let endDate2: Date;
      
      // Calculate time periods based on timeFrame
      switch (timeFrame) {
        case "last-month":
          endDate2 = new Date(today.getFullYear(), today.getMonth(), 1);
          startDate2 = new Date(endDate2.getFullYear(), endDate2.getMonth() - 1, 1);
          break;
        
        case "last-3-months":
          endDate2 = new Date(today.getFullYear(), today.getMonth(), 1);
          startDate2 = new Date(endDate2.getFullYear(), endDate2.getMonth() - 3, 1);
          break;
          
        case "last-6-months":
          endDate2 = new Date(today.getFullYear(), today.getMonth(), 1);
          startDate2 = new Date(endDate2.getFullYear(), endDate2.getMonth() - 6, 1);
          break;
          
        case "last-year":
          endDate2 = new Date(today.getFullYear(), today.getMonth(), 1);
          startDate2 = new Date(endDate2.getFullYear() - 1, endDate2.getMonth(), 1);
          break;
          
        case "custom":
        default:
          startDate2 = new Date(startDate || today.toISOString().split('T')[0]);
          endDate2 = new Date(endDate || today.toISOString().split('T')[0]);
          break;
      }
      
      // Format dates for AWS API (YYYY-MM-DD)
      const formatDate = (date: Date) => {
        return date.toISOString().split('T')[0];
      };
      
      // Determine groupBy dimension
      let groupByDimension = "SERVICE"; // Default
      if (groupBy) {
        switch (groupBy) {
          case "service":
            groupByDimension = "SERVICE";
            break;
          case "region":
            groupByDimension = "REGION";
            break;
          case "account":
            groupByDimension = "LINKED_ACCOUNT";
            break;
          case "none":
            groupByDimension = "";
            break;
        }
      }
      
      let promptText = `Please analyze my AWS costs from ${formatDate(startDate2)} to ${formatDate(endDate2)}`;
      
      if (groupByDimension) {
        promptText += ` grouped by ${groupBy || "service"}`;
      }
      
      promptText += `. Show me which ${groupBy === "none" ? "categories" : (groupBy || "service") + "s"} are costing the most and if there are any significant trends.`;
      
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

  // Prompt for viewing billing data
  server.prompt(
    "view-aws-billing",
    "Template for viewing AWS billing information",
    {},
    () => ({
      messages: [{
        role: "user",
        content: {
          type: "text",
          text: `Please show me my AWS billing data for the current month, broken down by service.`
        }
      }]
    })
  );
}
