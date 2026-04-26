#!/usr/bin/env python3
"""
修復 TypeScript 錯誤：在使用 t() 但沒有宣告 const { t } = useLanguage() 的函式中加入宣告。

策略：
1. 讀取 tsc 錯誤，找出有問題的行號
2. 對每個有問題的行，往上找到最近的函式定義
3. 在函式體開頭加入 const { t } = useLanguage();
"""
import re
import subprocess
import os

def get_tsc_errors():
    """執行 tsc 並收集 t 未定義的錯誤"""
    result = subprocess.run(
        ['npx', 'tsc', '--noEmit'],
        capture_output=True, text=True,
        cwd='/home/ubuntu/piggy-code-review'
    )
    output = result.stdout + result.stderr
    
    errors = {}  # filepath -> [line_numbers]
    for line in output.split('\n'):
        m = re.match(r'(.+\.tsx?)\((\d+),\d+\): error TS2304: Cannot find name .t.\.', line)
        if m:
            filepath = m.group(1)
            lineno = int(m.group(2))
            # Make absolute path
            if not filepath.startswith('/'):
                filepath = '/home/ubuntu/piggy-code-review/' + filepath
            if filepath not in errors:
                errors[filepath] = []
            errors[filepath].append(lineno)
    
    return errors


def find_enclosing_function(lines, error_line):
    """找到包含 error_line 的最近函式定義，返回函式體開始的行號（{後的第一行）"""
    # Search backwards from error_line
    for i in range(error_line - 1, -1, -1):
        line = lines[i]
        # Match function definitions
        is_func = (
            re.match(r'^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s+\w+', line) or
            re.match(r'^\s*(?:export\s+)?(?:const|let)\s+\w+\s*=\s*(?:async\s+)?\(', line) or
            re.match(r'^\s*(?:export\s+)?(?:const|let)\s+\w+\s*=\s*(?:async\s+)?function', line)
        )
        if is_func and '{' in line:
            # Check if this function already has const { t } = useLanguage()
            # Look ahead to find the function body
            brace_depth = 0
            func_body_lines = []
            for j in range(i, min(i + 200, len(lines))):
                func_body_lines.append(lines[j])
                brace_depth += lines[j].count('{') - lines[j].count('}')
                if brace_depth <= 0 and j > i:
                    break
            
            func_body = '\n'.join(func_body_lines)
            
            # Check if t is already declared in this function
            if 'const { t }' in func_body or "const {t}" in func_body or 'const { t,' in func_body:
                continue  # Already has t, look for outer function
            
            # Check if this function uses t() (it should, since we're searching from an error)
            if '{t("' in func_body or "{t('" in func_body:
                # Return the line after the opening brace
                # Find the line with the opening brace
                if line.rstrip().endswith('{'):
                    return i + 1  # Insert after this line (0-indexed)
                else:
                    # Opening brace might be on a different line
                    for j in range(i, min(i + 5, len(lines))):
                        if '{' in lines[j]:
                            return j + 1
    
    return None


def fix_file(filepath, error_lines):
    """修復一個檔案中的所有 t 未定義錯誤"""
    with open(filepath, 'r', encoding='utf-8') as f:
        lines = f.read().split('\n')
    
    # Find all functions that need const { t } = useLanguage()
    insert_positions = set()
    for error_line in error_lines:
        pos = find_enclosing_function(lines, error_line)
        if pos is not None:
            insert_positions.add(pos)
    
    if not insert_positions:
        print(f"  No fix found for: {os.path.basename(filepath)}")
        return 0
    
    # Insert from bottom to top to preserve line numbers
    new_lines = lines[:]
    for pos in sorted(insert_positions, reverse=True):
        # Determine indentation from surrounding code
        indent = "  "
        if pos < len(new_lines):
            next_line = new_lines[pos]
            indent_match = re.match(r'^(\s+)', next_line)
            if indent_match:
                indent = indent_match.group(1)
        
        new_lines.insert(pos, f'{indent}const {{ t }} = useLanguage();')
    
    # Ensure useLanguage is imported
    content = '\n'.join(new_lines)
    if 'useLanguage' not in content:
        # Add import
        last_import_end = 0
        for m in re.finditer(r'^import[^;]+;', content, re.MULTILINE):
            last_import_end = m.end()
        if last_import_end:
            content = content[:last_import_end] + '\nimport { useLanguage } from "@/contexts/LanguageContext";' + content[last_import_end:]
    
    with open(filepath, 'w', encoding='utf-8') as f:
        f.write(content)
    
    print(f"  Fixed: {os.path.basename(filepath)} ({len(insert_positions)} insertions at lines {sorted(insert_positions)})")
    return len(insert_positions)


if __name__ == "__main__":
    print("Getting TypeScript errors...")
    errors = get_tsc_errors()
    
    if not errors:
        print("No errors found!")
    else:
        total = 0
        for filepath, error_lines in errors.items():
            print(f"\nProcessing: {os.path.basename(filepath)} (errors at lines: {error_lines})")
            total += fix_file(filepath, error_lines)
        
        print(f"\nTotal insertions: {total}")
        print("\nRe-checking TypeScript errors...")
        result = subprocess.run(
            ['npx', 'tsc', '--noEmit'],
            capture_output=True, text=True,
            cwd='/home/ubuntu/piggy-code-review'
        )
        output = result.stdout + result.stderr
        remaining_errors = [l for l in output.split('\n') if 'error TS' in l]
        print(f"Remaining errors: {len(remaining_errors)}")
        for e in remaining_errors[:10]:
            print(f"  {e}")
