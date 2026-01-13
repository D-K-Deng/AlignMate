from pydantic import BaseModel, Field
from datetime import datetime
from typing import Optional, List, Any

class ApiResponse(BaseModel):
    success: bool
    data: Optional[Any] = None
    message: Optional[str] = None
    error: Optional[str] = None

class ChatByLineRequest(BaseModel):
    lineId: str
    checkpointId: str
    content: str
    timestamp: datetime

class Message(BaseModel):
    id: Optional[str] = Field(default=None, alias="_id")
    checkpointId: str
    type: str     
    content: str
    timestamp: datetime
    username: Optional[str] = None

    class Config:
        validate_by_name = True
        
class Checkpoint(BaseModel):
    id: Optional[str] = Field(default=None, alias="_id")
    title: str
    type: str 
    description: Optional[str]
    timestamp: datetime
    parentId: Optional[str]
    # Note: milestoneId removed - associations now managed via milestone.checkpoints array
    isActive: bool = False
    position: Optional[dict] 
    messages: List[str] = []  
    summary: Optional[str]
    lineId: Optional[str] = None
    username: Optional[str] = None

    class Config:
        validate_by_name = True

class Milestone(BaseModel):
    id: Optional[str] = Field(default=None, alias="_id")
    title: str
    description: Optional[str]
    status: str              # "completed" | "in_progress" | "pending"
    checkpoints: List[str]
    timestamp: datetime
    type: Optional[str] = None
    lineId: Optional[str] = None
    username: Optional[str] = None

    class Config:
        validate_by_name = True
        
        
class IntentionSuggestion(BaseModel):
    id: str       
    description: str       

class IntentionsRequest(BaseModel):
    question: str
    context: Optional[str] = None
    quotedMessage: Optional[str] = None
    checkpointId: str

class GenerateExpressionRequest(BaseModel):
    selectedIntentions: List[str]
    originalQuestion: str
    context: Optional[str] = None
    quotedMessage: Optional[str] = None
    checkpointId: str

class AcceptExpressionRequest(BaseModel):
    conversationId: str
    checkpointId: str
    linkedMessageId: Optional[str] = None
    accepted: bool = True

class GenerateExpressionResponse(BaseModel):
    expression: str
    conversationId: str
    
class AggregatedMessagesResponse(BaseModel):
    messages: List[Message]  
    preview: Optional[Message]   

class AggregatedMessagesApiResponse(BaseModel):
    success: bool
    data: AggregatedMessagesResponse
    message: Optional[str] = None
    error: Optional[str] = None

class MessageInput(BaseModel):
    type: str
    content: str
    
class MessageInputBatch(BaseModel):
    messages: List[MessageInput]
    
class MilestoneGenerationRequest(BaseModel):
    msg: str
    id: Optional[str] = None
    branch: bool = False
    checkpointId: Optional[str] = None
    rootCheckpointId: Optional[str] = None
    
class CheckpointSummaryRequest(BaseModel):
    checkpointId: str

class CheckpointPreferencesRequest(BaseModel):
    dimensions: List[str] = []

class CheckpointClickRequest(BaseModel):
    checkpointId: str
    source: Optional[str] = "memotree"

class MilestoneEditItem(BaseModel):
    id: Optional[str] = Field(default=None, alias="_id")
    title: str
    description: Optional[str] = ""
    type: Optional[str] = None

class BulkEditMilestonesRequest(BaseModel):
    lineId: str
    items: List[MilestoneEditItem]
    deleteIds: Optional[List[str]] = None

class AiSuggestedCancelRequest(BaseModel):
    draftId: str

class AiSuggestedApplyRequest(BaseModel):
    draftId: str
    items: List[MilestoneEditItem]
    deleteIds: Optional[List[str]] = None

class AiSuggestedUpdateCheckpointRequest(BaseModel):
    draftId: str
    checkpointId: str

class RebindMilestoneCheckpointRequest(BaseModel):
    lineId: str
    checkpointId: str
    fromCheckpointId: Optional[str] = None


class UserLoginRequest(BaseModel):
    username: str
    pin: Optional[str] = None
    
