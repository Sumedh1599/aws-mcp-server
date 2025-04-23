import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  CloudWatchClient,
  ListMetricsCommand,
  GetMetricDataCommand,
  PutMetricAlarmCommand,
  DescribeAlarmsCommand
} from "@aws-sdk/client-cloudwatch";
import {
  CloudWatchLogsClient,
  DescribeLogGroupsCommand,
  GetLogEventsCommand
} from "@aws-sdk/client-cloudwatch-logs";
import { getClientConfig } from "../utils/aws-config.js";
import { handleAwsError, formatAwsResponse } from "../utils/error-handler.js";

// Initialize CloudWatch clients
const cloudwatchClient = new CloudWatchClient(getClientConfig());
const logsClient = new CloudWatchLogsClient(getClientConfig());

// Schemas for CloudWatch operations
const getLogEventsSchema = z.object({
  logGroupName: z.string().describe("The CloudWatch log group name"),
  logStreamName: z.string().describe("The CloudWatch log stream name"),
  startTime: z.number().optional().describe("The start time of the logs in milliseconds since epoch"),
  endTime: z.number().optional().describe("The end time of the logs in milliseconds since epoch"),
  limit: z.number().optional().describe("The maximum number of log events to return")
});

const getMetricDataSchema = z.object({
  metricNamespace: z.string().describe("The CloudWatch metric namespace"),
  metricName: z.string().describe("The CloudWatch metric name"),
  startTime: z.string().describe("The start time for metric data (ISO date string)"),
  endTime: z.string().describe("The end time for metric data (ISO date string)"),
  period: z.number().optional().describe("The granularity of the returned data in seconds"),
  statistic: z.enum(["Average", "Sum", "Minimum", "Maximum", "SampleCount"]).optional().describe("The statistic to return"),
  dimensions: z.record(z.string()).optional().describe("Metric dimensions (name-value pairs)")
});

const createAlarmSchema = z.object({
  alarmName: z.string().describe("The name of the alarm"),
  metricNamespace: z.string().describe("The CloudWatch metric namespace"),
  metricName: z.string().describe("The CloudWatch metric name"),
  threshold: z.number().describe("The threshold value for the alarm"),
  comparisonOperator: z.enum([
    "GreaterThanOrEqualToThreshold", 
    "GreaterThanThreshold", 
    "LessThanThreshold", 
    "LessThanOrEqualToThreshold"
  ]).describe("The comparison operator"),
  evaluationPeriods: z.number().describe("The number of periods to evaluate"),
  period: z.number().describe("The period in seconds"),
  statistic: z.enum(["Average", "Sum", "Minimum", "Maximum", "SampleCount"]).describe("The statistic to use"),
  alarmDescription: z.string().optional().describe("A description of the alarm"),
  dimensions: z.record(z.string()).optional().describe("Metric dimensions (name-value pairs)")
});

export async function cloudwatchModule(server: McpServer) {
  // Resource: List CloudWatch log groups
  server.resource(
    "cloudwatch-log-groups",
    "cloudwatch://logs/groups",
    async (uri) => {
      try {
        const command = new DescribeLogGroupsCommand({});
        const response = await logsClient.send(command);
        
        const logGroupsText = response.logGroups?.map(group => {
          return `Name: ${group.logGroupName}
Created: ${new Date(group.creationTime || 0).toISOString()}
Retention: ${group.retentionInDays || 'Indefinite'} days
--------------------------`;
        }).join("\n") || "No CloudWatch log groups found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: logGroupsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving CloudWatch log groups: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: Get log events for a specific log group and stream
  server.resource(
    "cloudwatch-log-events",
    new ResourceTemplate("cloudwatch://logs/group/{logGroupName}/stream/{logStreamName}", { list: undefined }),
    async (uri, { logGroupName, logStreamName }) => {
      try {
        const command = new GetLogEventsCommand({
          logGroupName: String(logGroupName),
          logStreamName: String(logStreamName),
          limit: 100  // Default limit
        });
        
        const response = await logsClient.send(command);
        
        const eventsText = response.events?.map(event => {
          const timestamp = new Date(event.timestamp || 0).toISOString();
          return `[${timestamp}] ${event.message}`;
        }).join("\n") || "No log events found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: eventsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving CloudWatch log events: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: List CloudWatch metrics
  server.resource(
    "cloudwatch-metrics",
    new ResourceTemplate("cloudwatch://metrics?namespace={namespace}", { list: undefined }),
    async (uri, { namespace }) => {
      try {
        const command = new ListMetricsCommand({
          Namespace: String(namespace)
        });
        
        const response = await cloudwatchClient.send(command);
        
        const metricsText = response.Metrics?.map(metric => {
          const dimensions = metric.Dimensions?.map(dim => `${dim.Name}=${dim.Value}`).join(", ") || "None";
          return `Metric Name: ${metric.MetricName}
Namespace: ${metric.Namespace}
Dimensions: ${dimensions}
--------------------------`;
        }).join("\n") || "No CloudWatch metrics found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: metricsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving CloudWatch metrics: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Resource: List CloudWatch alarms
  server.resource(
    "cloudwatch-alarms",
    "cloudwatch://alarms",
    async (uri) => {
      try {
        const command = new DescribeAlarmsCommand({});
        const response = await cloudwatchClient.send(command);
        
        const alarmsText = response.MetricAlarms?.map(alarm => {
          return `Alarm Name: ${alarm.AlarmName}
Description: ${alarm.AlarmDescription || 'No description'}
Metric: ${alarm.Namespace}/${alarm.MetricName}
Threshold: ${alarm.Threshold} ${alarm.ComparisonOperator}
State: ${alarm.StateValue} (${alarm.StateReason || 'No reason provided'})
--------------------------`;
        }).join("\n") || "No CloudWatch alarms found";
        
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: alarmsText
          }]
        };
      } catch (error) {
        return {
          contents: [{
            uri: uri.href,
            mimeType: "text/plain",
            text: `Error retrieving CloudWatch alarms: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );

  // Tool: Get log events
  server.tool(
    "get-log-events",
    "Get CloudWatch log events for a specific log group and stream",
    getLogEventsSchema.shape,
    async ({ logGroupName, logStreamName, startTime, endTime, limit }) => {
      try {
        const command = new GetLogEventsCommand({
          logGroupName,
          logStreamName,
          startTime,
          endTime,
          limit: limit || 100
        });
        
        const response = await logsClient.send(command);
        
        const eventsText = response.events?.map(event => {
          const timestamp = new Date(event.timestamp || 0).toISOString();
          return `[${timestamp}] ${event.message}`;
        }).join("\n") || "No log events found";
        
        return {
          content: [{
            type: "text",
            text: `Log events for ${logGroupName}/${logStreamName}:\n\n${eventsText}`
          }]
        };
      } catch (error) {
        return handleAwsError(error);
      }
    }
  );

  // Tool: Get metric data
  server.tool(
    "get-metric-data",
    "Get CloudWatch metric data for analysis",
    getMetricDataSchema.shape,
    async ({ metricNamespace, metricName, startTime, endTime, period, statistic, dimensions }) => {
      try {
        // Parse date strings to Date objects
        const startDate = new Date(startTime);
        const endDate = new Date(endTime);
        
        // Convert dimensions object to CloudWatch dimensions array
        const metricDimensions = dimensions 
          ? Object.entries(dimensions).map(([Name, Value]) => ({ Name, Value })) 
          : undefined;
        
        const metricDataQueries = [{
          Id: "m1",
          MetricStat: {
            Metric: {
              Namespace: metricNamespace,
              MetricName: metricName,
              Dimensions: metricDimensions
            },
            Period: period || 60,
            Stat: statistic || "Average"
          }
        }];
        
        const command = new GetMetricDataCommand({
          StartTime: startDate,
          EndTime: endDate,
          MetricDataQueries: metricDataQueries
        });
        
        const response = await cloudwatchClient.send(command);
        
        let resultText = "";
        if (response.MetricDataResults && response.MetricDataResults.length > 0) {
          const result = response.MetricDataResults[0];
          resultText = `Metric: ${metricNamespace}/${metricName}\n`;
          resultText += `Label: ${result.Label}\n\n`;
          
          // Format timestamp and value pairs
          if (result.Timestamps && result.Values) {
            const pairs = result.Timestamps.map((timestamp, index) => {
              const value = result.Values![index];
              return `[${new Date(timestamp).toISOString()}] ${value}`;
            });
            resultText += pairs.join("\n");
          } else {
            resultText += "No data points available for the specified time range.";
          }
        } else {
          resultText = "No metric data results returned.";
        }
        
        return {
          content: [{
            type: "text",
            text: resultText
          }]
        };
      } catch (error) {
        return handleAwsError(error);
      }
    }
  );

  // Tool: Create CloudWatch alarm
  server.tool(
    "create-cloudwatch-alarm",
    "Create a CloudWatch alarm for a metric",
    createAlarmSchema.shape,
    async ({ 
      alarmName, 
      metricNamespace, 
      metricName, 
      threshold, 
      comparisonOperator, 
      evaluationPeriods, 
      period, 
      statistic, 
      alarmDescription, 
      dimensions 
    }) => {
      try {
        // Convert dimensions object to CloudWatch dimensions array
        const metricDimensions = dimensions 
          ? Object.entries(dimensions).map(([Name, Value]) => ({ Name, Value })) 
          : undefined;
        
        const command = new PutMetricAlarmCommand({
          AlarmName: alarmName,
          AlarmDescription: alarmDescription,
          MetricName: metricName,
          Namespace: metricNamespace,
          Statistic: statistic,
          Dimensions: metricDimensions,
          Period: period,
          EvaluationPeriods: evaluationPeriods,
          Threshold: threshold,
          ComparisonOperator: comparisonOperator,
          ActionsEnabled: true
        });
        
        await cloudwatchClient.send(command);
        
        return {
          content: [{
            type: "text",
            text: `Successfully created CloudWatch alarm "${alarmName}" for metric ${metricNamespace}/${metricName}.`
          }]
        };
      } catch (error) {
        return handleAwsError(error);
      }
    }
  );

  // Prompt: CloudWatch Logs Template
  server.prompt(
    "view-logs",
    "Template for viewing CloudWatch logs",
    {
      logGroupName: z.string(),
      logStreamName: z.string(),
      timeRange: z.enum(["last-hour", "last-day", "custom"]),
      startTime: z.string().optional(),
      endTime: z.string().optional()
    },
    ({ logGroupName, logStreamName, timeRange, startTime, endTime }) => {
      let promptText = `Please show me the logs from CloudWatch log group "${logGroupName}" and stream "${logStreamName}"`;
      
      switch (timeRange) {
        case "last-hour":
          promptText += " from the last hour.";
          break;
        
        case "last-day":
          promptText += " from the last 24 hours.";
          break;
          
        case "custom":
          promptText += ` from ${startTime} to ${endTime}.`;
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

  // Prompt: CloudWatch Metrics Template
  server.prompt(
    "analyze-metrics",
    "Template for analyzing CloudWatch metrics",
    {
      metricNamespace: z.string(),
      metricName: z.string(),
      timeRange: z.enum(["last-hour", "last-day", "last-week", "custom"]),
      startTime: z.string().optional(),
      endTime: z.string().optional()
    },
    ({ metricNamespace, metricName, timeRange, startTime, endTime }) => {
      let promptText = `Please analyze the CloudWatch metric "${metricName}" from namespace "${metricNamespace}"`;
      
      switch (timeRange) {
        case "last-hour":
          promptText += " for the last hour.";
          break;
        
        case "last-day":
          promptText += " for the last 24 hours.";
          break;
          
        case "last-week":
          promptText += " for the last 7 days.";
          break;
          
        case "custom":
          promptText += ` from ${startTime} to ${endTime}.`;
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
