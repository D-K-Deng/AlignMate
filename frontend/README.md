# Service Layer Documentation

This service layer provides a clean abstraction between the frontend UI components and backend APIs. It includes comprehensive error handling, logging, and mock implementations for development.

## Architecture Overview

```
Frontend Components
       ↓
   ServiceAdapter  ← High-level integration layer
       ↓
Individual Services ← ChatService, ConsulterService, etc.
       ↓
   ApiClient      ← HTTP client with retry logic
       ↓
   Backend APIs
```

## Services

### 1. ChatService
Handles standard chat conversations (one question → one text answer).

```typescript
import { chatService } from '@/services'

// Send a message and get AI response
const response = await chatService.sendMessage(checkpointId, userMessage)

// Get chat history
const history = await chatService.getChatHistory(checkpointId)

// Stream response (for real-time AI responses)
await chatService.sendMessageStream(checkpointId, userMessage, 
  (chunk) => console.log(chunk), // Handle each chunk
  (full) => console.log(full)    // Handle complete response
)
```

### 2. ConsulterService
Handles structured two-step AI interactions (question → intentions → expression).

```typescript
import { consulterService } from '@/services'

// Step 1: Get intention suggestions
const intentions = await consulterService.getIntentionSuggestions(
  question, context, quotedMessage, checkpointId
)

// Step 2: Generate expression from selected intentions
const result = await consulterService.generateExpression(
  selectedIntentions, originalQuestion, context, quotedMessage, checkpointId
)
```

### 3. CheckpointService
Manages checkpoints and their associated messages.

```typescript
import { checkpointService } from '@/services'

// Get all checkpoints
const checkpoints = await checkpointService.getCheckpoints()

// Create new checkpoint
const checkpoint = await checkpointService.createCheckpoint({
  title: 'New Checkpoint',
  description: 'Description',
  type: 'normal'
})

// Create branch checkpoint
const branch = await checkpointService.createBranchCheckpoint(parentId, {
  title: 'Branch Checkpoint',
  description: 'Branch description'
})

// Add messages to checkpoint
await checkpointService.addMessagesToCheckpoint(checkpointId, messages)
```

### 4. MilestoneService
Fetches backend-generated milestones (read-only operations).

```typescript
import { milestoneService } from '@/services'

// Get all milestones
const milestones = await milestoneService.getMilestones()

// Refresh milestones based on current state
const updated = await milestoneService.refreshMilestones(currentCheckpointId)
```

## ServiceAdapter (Recommended)

The ServiceAdapter provides high-level methods that integrate multiple services and handle complex workflows:

```typescript
import { serviceAdapter } from '@/services'

// Send chat message with full integration
const response = await serviceAdapter.sendChatMessage(
  checkpointId, 
  content,
  (userMsg) => console.log('User:', userMsg),
  (aiMsg) => console.log('AI:', aiMsg)
)

// Process consulter workflow
const { intentions } = await serviceAdapter.processConsulterWorkflow(
  question, checkpointId, context, quotedMessage
)

// Generate expression
const expression = await serviceAdapter.generateConsulterExpression(
  selectedIntentions, question, checkpointId
)

// Load initial data
const { checkpoints, milestones } = await serviceAdapter.loadInitialData()
```

## Configuration

### Mock Mode
By default, services run in mock mode during development:

```typescript
import { apiClient, initializeServices } from '@/services'

// Check if in mock mode
console.log('Mock mode:', apiClient.isMockMode())

// Configure services
initializeServices({
  apiBaseUrl: 'https://your-api.com',
  mockMode: false, // Use real APIs
  timeout: 30000,
  retries: 3
})
```

### Environment Variables
```bash
# .env.local
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api
NEXT_PUBLIC_USE_MOCK_API=false  # Set to true to force mock mode
```

## Error Handling

All services use consistent error handling:

```typescript
import { ServiceException } from '@/services'

try {
  const result = await chatService.sendMessage(checkpointId, message)
} catch (error) {
  if (error instanceof ServiceException) {
    console.error('Service error:', error.code, error.message)
  } else {
    console.error('Unexpected error:', error)
  }
}
```

## Logging

The service layer includes comprehensive logging:

```typescript
import { serviceLogger, LogLevel } from '@/services'

// Set log level
serviceLogger.setLogLevel(LogLevel.DEBUG)

// Get recent logs
const logs = serviceLogger.getRecentLogs(100)

// Get logs for specific service
const chatLogs = serviceLogger.getServiceLogs('ChatService')

// Export logs for debugging
const logData = serviceLogger.exportLogs()
```

## Integration with AppStore

To integrate services with your existing appStore, use the ServiceAdapter:

```typescript
// In your store actions
import { serviceAdapter } from '@/services'

const sendMessage = async (content: string) => {
  try {
    const response = await serviceAdapter.sendChatMessage(
      currentCheckpointId,
      content,
      (userMsg) => addMessage(userMsg),      // Add to store
      (aiMsg) => addMessage(aiMsg)           // Add to store
    )
  } catch (error) {
    console.error('Failed to send message:', error)
    // Handle error in UI
  }
}
```

## Backend Integration

When your backend is ready:

1. Set `NEXT_PUBLIC_USE_MOCK_API=false`
2. Update `NEXT_PUBLIC_API_BASE_URL` to your backend URL
3. Ensure your backend APIs match the expected request/response formats defined in `types.ts`

The service layer will automatically switch from mock mode to real API calls.

## API Contracts

The service layer defines clear API contracts in `types.ts`. Your backend should implement these endpoints:

- `POST /api/chat/send` - Send chat message
- `GET /api/chat/history` - Get chat history
- `POST /api/consulter/intentions` - Get intention suggestions
- `POST /api/consulter/generate` - Generate expression
- `GET /api/checkpoints` - Get checkpoints
- `POST /api/checkpoints` - Create checkpoint
- `POST /api/checkpoints/branch` - Create branch checkpoint
- `GET /api/milestones` - Get milestones
- `POST /api/milestones/refresh` - Refresh milestones

Each endpoint should return responses in the format:
```typescript
{
  success: boolean
  data: T
  message?: string
  error?: string
}
```