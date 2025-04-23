# AWS MCP Server Installation Guide

This guide walks you through setting up and running the AWS MCP Server.

## Prerequisites

1. **Node.js**: Version 16 or later
2. **npm**: Latest version recommended
3. **AWS Credentials**: Properly configured AWS credentials with appropriate permissions

## AWS Credentials Setup

Before running the server, you need to set up AWS credentials. Choose one of these methods:

### Method 1: AWS CLI Configuration (Recommended)

1. Install the AWS CLI: [Installation Guide](https://aws.amazon.com/cli/)
2. Configure your credentials:
   ```
   aws configure
   ```
3. Enter your AWS Access Key ID, Secret Access Key, default region, and output format

### Method 2: Environment Variables

Set the following environment variables:

```bash
# For Linux/macOS
export AWS_ACCESS_KEY_ID=your_access_key
export AWS_SECRET_ACCESS_KEY=your_secret_key
export AWS_REGION=your_region

# For Windows PowerShell
$env:AWS_ACCESS_KEY_ID="your_access_key"
$env:AWS_SECRET_ACCESS_KEY="your_secret_key"
$env:AWS_REGION="your_region"

# For Windows Command Prompt
set AWS_ACCESS_KEY_ID=your_access_key
set AWS_SECRET_ACCESS_KEY=your_secret_key
set AWS_REGION=your_region
```

## Installation

1. Clone or download this repository
2. Navigate to the project directory
3. Install dependencies:
   ```
   npm install
   ```
4. Build the project:
   ```
   npm run build
   ```

## Running the Server

### Using the convenience scripts:

#### On Linux/macOS:
```bash
./start.sh
```

#### On Windows:
```bash
start.bat
```

### Manual start:
```bash
npm run build
node build/index.js
```

## Using with Claude for Desktop

To use this server with Claude for Desktop, add it to your MCP servers configuration:

1. Open or create `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows)
2. Add the server configuration:

```json
{
  "mcpServers": {
    "aws-mcp": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/AWS-MCP/build/index.js"]
    }
  }
}
```

3. Replace `/ABSOLUTE/PATH/TO/AWS-MCP` with the actual path to your AWS-MCP directory
4. Restart Claude for Desktop

## Troubleshooting

### AWS Permissions Issues

- Ensure your AWS credentials have the necessary permissions for the AWS services being accessed
- Check CloudTrail logs for any permission errors
- Try creating an IAM user with specific permissions for this application

### Connection Problems

- Verify your AWS credentials are properly configured
- Ensure you have network connectivity to AWS services
- Check that your AWS region is correctly set
- Check if your organization has any VPC or networking restrictions

### Server Startup Issues

- Make sure you've built the project with `npm run build`
- Check for any error messages in the console
- Verify that Node.js is in your PATH
- Try running with increased logging: `NODE_DEBUG=* node build/index.js`

### Claude Integration Issues

- Check Claude's logs for MCP-related errors at `~/Library/Logs/Claude/mcp*.log` (macOS) or `%APPDATA%\Claude\logs\mcp*.log` (Windows)
- Verify the path in your `claude_desktop_config.json` is correct and absolute
- Make sure Claude for Desktop is completely restarted after configuration changes

## Required AWS Permissions

This MCP server requires AWS credentials with the following permissions:

### Lambda
- `lambda:ListFunctions`
- `lambda:GetFunction`
- `lambda:Invoke`

### S3
- `s3:ListBuckets`
- `s3:ListObjects`
- `s3:GetObject`
- `s3:PutObject`
- `s3:DeleteObject`

### DynamoDB
- `dynamodb:ListTables`
- `dynamodb:DescribeTable`
- `dynamodb:Scan`
- `dynamodb:GetItem`
- `dynamodb:PutItem`
- `dynamodb:DeleteItem`
- `dynamodb:Query`

### CloudWatch
- `cloudwatch:ListMetrics`
- `cloudwatch:GetMetricData`
- `cloudwatch:PutMetricAlarm`
- `cloudwatch:DescribeAlarms`
- `logs:DescribeLogGroups`
- `logs:GetLogEvents`

### CodeBuild
- `codebuild:ListProjects`
- `codebuild:BatchGetProjects`
- `codebuild:StartBuild`
- `codebuild:BatchGetBuilds`
- `codebuild:ListBuildsForProject`

### API Gateway
- `apigateway:GET`
- `apigateway:POST`

Consider creating a custom IAM policy that includes only these necessary permissions for security best practices.

## Security Considerations

- Use IAM roles with the principle of least privilege
- Consider using temporary credentials rather than long-term access keys
- Rotate your AWS access keys regularly
- Never commit AWS credentials to version control
- Monitor AWS CloudTrail for unexpected API calls
- Consider using AWS Organizations Service Control Policies for additional guardrails
