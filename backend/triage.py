import torch
import torch.nn as nn
from transformers import DistilBertForSequenceClassification, DistilBertTokenizer
import logging

logger = logging.getLogger(__name__)

# NOTE: This is a scaffold. 
# In a real scenario, you'd load the fine-tuned model here:
# model = DistilBertForSequenceClassification.from_pretrained("your-hf-username/rapidaid-triage")
# tokenizer = DistilBertTokenizer.from_pretrained("your-hf-username/rapidaid-triage")

CATEGORIES = ["cardiac", "trauma", "fire", "crime", "other"]

class TriageEngine:
    def __init__(self):
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        # Load a base model for demo purposes until fine-tuned version is pulled
        try:
            self.tokenizer = DistilBertTokenizer.from_pretrained("distilbert-base-uncased")
            self.model = DistilBertForSequenceClassification.from_pretrained(
                "distilbert-base-uncased", num_labels=len(CATEGORIES)
            )
            self.model.to(self.device)
            self.model.eval()
            logger.info("Triage engine initialized.")
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            self.model = None

    def predict(self, text: str):
        if not self.model:
            return {"category": "unknown", "severity": 0.5, "confidence": 0.0}

        inputs = self.tokenizer(text, return_tensors="pt", truncation=True, padding=True)
        inputs = {k: v.to(self.device) for k, v in inputs.items()}

        with torch.no_grad():
            outputs = self.model(**inputs)
            logits = outputs.logits
            probs = torch.nn.functional.softmax(logits, dim=-1)
            
            # Get the highest probability category
            confidence, predicted_class = torch.max(probs, dim=1)
            
            category = CATEGORIES[predicted_class.item()]
            
            # Simulate severity calculation (In reality, output by model)
            # Higher confidence in critical categories (cardiac, trauma, fire) = higher severity
            severity = confidence.item()
            if category in ["cardiac", "trauma", "fire"]:
                severity = min(1.0, severity + 0.2)
                
        return {
            "category": category,
            "severity": round(severity, 2),
            "confidence": round(confidence.item(), 2)
        }

# Cost-Sensitive Loss Function Example (Used during training)
class CostSensitiveLoss(nn.Module):
    def __init__(self, cost_matrix):
        super().__init__()
        self.cost_matrix = torch.tensor(cost_matrix)
        
    def forward(self, logits, targets):
        probs = torch.nn.functional.softmax(logits, dim=-1)
        # Calculate loss based on misclassification cost
        # Heavy penalty for misclassifying high-severity as low-severity
        batch_size = logits.size(0)
        loss = 0.0
        for i in range(batch_size):
            target_class = targets[i]
            for j in range(logits.size(1)):
                if j != target_class:
                    cost = self.cost_matrix[target_class][j]
                    loss += probs[i][j] * cost
        return loss / batch_size
