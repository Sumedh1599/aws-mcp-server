/**
 * Common error handling utilities
 */

// Convert AWS SDK errors into MCP-compatible tool responses
export const handleAwsError = (error: unknown) => {
  console.error("AWS Error:", error);
  
  // Extract useful information from the error
  const errorMessage = error instanceof Error 
    ? error.message 
    : String(error);
  
  // Check for common AWS errors that need better explanations
  if (errorMessage.includes("is not authorized to perform")) {
    return {
      content: [{
        type: "text" as const,
        text: `${errorMessage}\n\nThis error indicates a permissions issue with the AWS IAM role/user. Please check that your IAM role has the necessary permissions for this operation. You may need to add the specific service permission to your IAM policy.`
      }],
      isError: true
    };
  }
  
  if (errorMessage.includes("Function not found")) {
    return {
      content: [{
        type: "text" as const,
        text: `${errorMessage}\n\nThis error indicates that the Lambda function doesn't exist or the MCP server doesn't have permission to access it. Please check that the function name is correct and exists in the same AWS region as configured for this MCP server.`
      }],
      isError: true
    };
  }
  
  // Return a formatted error response
  return {
    content: [{
      type: "text" as const,
      text: `Error: ${errorMessage}`
    }],
    isError: true
  };
};

// Format AWS SDK responses for better readability
export const formatAwsResponse = (data: any): string => {
  try {
    // Remove any sensitive information
    const sanitized = sanitizeAwsResponse(data);
    
    // Format as indented JSON
    return JSON.stringify(sanitized, null, 2);
  } catch (error) {
    console.error("Error formatting AWS response:", error);
    return String(data);
  }
};

// Sanitize AWS responses to remove sensitive information
const sanitizeAwsResponse = (data: any): any => {
  if (!data) return data;
  
  // For arrays, sanitize each element
  if (Array.isArray(data)) {
    return data.map(item => sanitizeAwsResponse(item));
  }
  
  // For objects, sanitize each property
  if (typeof data === 'object') {
    const sanitized: any = {};
    
    // Copy and sanitize each property
    for (const [key, value] of Object.entries(data)) {
      // Skip sensitive fields (add any other sensitive fields as needed)
      if (['credentials', 'SecretKey', 'SecretAccessKey', 'Password', 'Token'].includes(key)) {
        sanitized[key] = '[REDACTED]';
        continue;
      }
      
      // Recursively sanitize objects
      sanitized[key] = sanitizeAwsResponse(value);
    }
    
    return sanitized;
  }
  
  // Return primitive values unchanged
  return data;
};
