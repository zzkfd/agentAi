package runtime

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"
)

// The built-in rehearsal uses the real LOOP scheduler and gates, but has
// no shell, network, external agent or user-supplied executable.
type rehearsalSandbox struct{ id, dir string }

func (s *rehearsalSandbox) ID() string                  { return s.id }
func (s *rehearsalSandbox) Workspace() string           { return s.dir }
func (s *rehearsalSandbox) Driver() string              { return "rehearsal" }
func (s *rehearsalSandbox) Close(context.Context) error { return nil }
func (s *rehearsalSandbox) Exec(ctx context.Context, c CommandSpec, _ EventSink) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	if len(c.Argv) != 3 || c.Argv[0] != "sh" || c.Argv[1] != "-lc" {
		return "", fmt.Errorf("样例环境只接受内置步骤")
	}
	lines := strings.Split(strings.TrimSpace(c.Argv[2]), "\n")
	step := lines[len(lines)-1]
	r, err := os.OpenRoot(s.dir)
	if err != nil {
		return "", err
	}
	defer r.Close()
	result, err := rehearse(r, step)
	if err != nil {
		return result, err
	}
	if err = r.WriteFile(strings.TrimPrefix(step, "fixture:")+".md", []byte(result+"\n"), 0600); err != nil {
		return "", err
	}
	return result, nil
}

type sampleCheck struct {
	ID, Title string
	Pass      bool
}

func sampleCases(descendants bool) []sampleCheck {
	// A new site is created after a session already has a grant on its parent.
	parent := map[string]string{"east": "city", "west": "city"}
	allowed := func(grant string, includeChildren bool, site string) bool {
		for site != "" {
			if site == grant {
				return true
			}
			if !includeChildren || !descendants {
				return false
			}
			site = parent[site]
		}
		return false
	}
	parent["new"] = "east"
	return []sampleCheck{
		{"T01", "含下级授权可以看新站点", allowed("east", true, "new")},
		{"T02", "同级机构不可见", !allowed("west", true, "new")},
		{"T03", "单机构授权不扩大", !allowed("east", false, "new")},
		{"T04", "已登录的市级账号可看新站点", allowed("city", true, "new")},
		{"T05", "原有直接授权不受影响", allowed("east", false, "east")},
	}
}
func rehearse(r *os.Root, key string) (string, error) {
	const policy = "sample-policy.json"
	switch key {
	case "fixture:scope":
		return "R01 · 新增下级机构自动授权\n已有“含下级”授权覆盖新增后代，单机构和同级授权不变。\n本次验证内存中的组织树，不访问真实人员、数据库或 IAM。", nil
	case "fixture:design":
		return "按当前组织树向上查找已授权祖先，直接授权优先。单机构授权不向下扩展。涉及接口、数据权限与回归测试。", nil
	case "fixture:contract":
		return "GET /orgs/visible（样例）\n请求 " + "{\"grant\":\"east\",\"includeChildren\":true}\n响应 {\"items\":[\"east\",\"new\"]}\n不增加授权表。身份由服务端读取。", nil
	case "fixture:tests":
		return "R01 · T01 含下级可见，T02 同级隔离，T03 单机构隔离，T04 已登录祖先账号可见，T05 原直接授权不变。", nil
	case "fixture:implement", "fixture:broken":
		// Introduce a known regression once, then select the corrected fixture on rework.
		_, e := r.Stat(policy)
		fixed := e == nil && key != "fixture:broken"
		buf, _ := json.Marshal(fixed)
		if err := r.WriteFile(policy, buf, 0600); err != nil {
			return "", err
		}
		if !fixed {
			return "故障样例 · 只有直接授权，未包含新增后代。", nil
		}
		return "已切换到修复样例 · 按当前组织树校验祖先授权。", nil
	case "fixture:review", "fixture:integration", "fixture:regression":
		raw, e := r.ReadFile(policy)
		var fixed bool
		if e != nil || json.Unmarshal(raw, &fixed) != nil {
			return "", fmt.Errorf("未找到样例授权策略")
		}
		checks := sampleCases(fixed)
		var lines []string
		count := 0
		for _, c := range checks {
			state := "失败"
			if c.Pass {
				count++
				state = "通过"
			}
			lines = append(lines, fmt.Sprintf("R01 · %s · %s · %s", c.ID, c.Title, state))
		}
		report := fmt.Sprintf("合成数据 · %d/%d 通过\n", count, len(checks)) + strings.Join(lines, "\n")
		if count != len(checks) {
			if err := r.WriteFile("first-failure.md", []byte(report), 0600); err != nil {
				return "", err
			}
			return report, fmt.Errorf("%s", report)
		}
		return report, nil
	default:
		return "", fmt.Errorf("样例模式禁止执行自定义命令")
	}
}
