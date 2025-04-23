/**
 * Shared AWS configuration for all services
 */

// Default AWS region if not specified in environment
export const DEFAULT_REGION = "us-east-1";

// Get the AWS region from environment or use default
export const getRegion = (): string => {
  return process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || DEFAULT_REGION;
};

// Get AWS credentials configuration
export const getCredentials = () => {
  // The AWS SDK will automatically use credentials from:
  // - Environment variables (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY)
  // - Shared credentials file (~/.aws/credentials)
  // - EC2 instance profile credentials (if running on EC2)
  // - Container credentials (if running in ECS)
  
  // This function is a placeholder for any custom credential handling you might need
  return {};
};

// Common options for AWS clients
export const getClientConfig = () => {
  return {
    region: getRegion(),
    ...getCredentials()
  };
};
