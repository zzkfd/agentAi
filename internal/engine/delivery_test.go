package engine

import (
	"agentflow/internal/domain"
	"errors"
	"testing"
)

func TestDeliveryRepeatedFailure(t *testing.T) {
	check := domain.WorkflowNode{ID: "review", StopOnRepeat: true}
	err := errors.New("T01 failed")
	target := &domain.NodeRun{Feedback: automaticFeedback(check, err), ReworkCount: 1}
	if !repeatedFailure(check, target, err) {
		t.Fatal("expected automatic rework stop")
	}
	if repeatedFailure(check, target, errors.New("T02 failed")) || repeatedFailure(check, nil, err) {
		t.Fatal("unrelated failure")
	}
	check.ID = "integration"
	if repeatedFailure(check, target, err) {
		t.Fatal("unrelated gate")
	}
	check.ID = "review"
	check.StopOnRepeat = false
	if repeatedFailure(check, target, err) {
		t.Fatal("upstream workflow changed")
	}
}
