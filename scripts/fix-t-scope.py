#!/usr/bin/env python3
"""
修復 TypeScript 錯誤：在使用 t() 但沒有宣告 const { t } = useLanguage() 的 component 中加入宣告。

策略：
1. 找到所有使用 {t(" 但沒有 const { t } 宣告的函式/component
2. 在函式體的第一行加入 const { t } = useLanguage();
"""
import re
import os

def fix_file(filepath: str) -> int:
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
    
    original = content
    count = 0
    
    # Check if file uses t() at all
    if '{t("' not in content and "{t('" not in content:
        return 0
    
    # Check if useLanguage is imported
    if 'useLanguage' not in content:
        # Add import after the last import line
        import_pattern = r'(import[^;]+;)\n(?!import)'
        last_import_match = None
        for m in re.finditer(r'^import[^;]+;', content, re.MULTILINE):
            last_import_match = m
        
        if last_import_match:
            insert_pos = last_import_match.end()
            content = content[:insert_pos] + '\nimport { useLanguage } from "@/contexts/LanguageContext";' + content[insert_pos:]
            count += 1
    
    # Find all function/component definitions that use t() but don't have const { t } = useLanguage()
    # Pattern: function FuncName(...) { or const FuncName = (...) => {
    # We need to find the function body and check if t is used but not declared
    
    # Split content into lines for processing
    lines = content.split('\n')
    result_lines = []
    i = 0
    
    while i < len(lines):
        line = lines[i]
        result_lines.append(line)
        
        # Detect function/component start
        # Match: function Name( or const Name = ( or export default function Name(
        func_start = re.match(r'^(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s+\w+\s*\(', line)
        arrow_func = re.match(r'^(?:export\s+)?(?:const|let)\s+\w+\s*=\s*(?:async\s+)?\(', line)
        
        if (func_start or arrow_func) and '{' in line:
            # Found a function start - look ahead to find the function body
            # Count braces to find the function scope
            brace_count = line.count('{') - line.count('}')
            func_lines = [line]
            j = i + 1
            
            # Collect the entire function body
            while j < len(lines) and brace_count > 0:
                func_lines.append(lines[j])
                brace_count += lines[j].count('{') - lines[j].count('}')
                j += 1
            
            func_body = '\n'.join(func_lines)
            
            # Check if this function uses t() but doesn't declare it
            uses_t = '{t("' in func_body or "{t('" in func_body
            has_t_decl = 'const { t }' in func_body or "const {t}" in func_body or 'const { t,' in func_body
            
            if uses_t and not has_t_decl:
                # Find the opening brace position and insert after it
                # Look for the first { in the function definition line
                # Then insert const { t } = useLanguage(); as the first statement
                
                # Find the line after the opening brace
                # The function body starts after the { on the function definition line
                opening_brace_line_idx = len(result_lines) - 1
                
                # Insert const { t } = useLanguage(); after the opening brace
                # Find the position in result_lines where we need to insert
                # We need to insert after the line that has the opening brace
                
                # Check if the opening brace is at the end of the current line
                if line.rstrip().endswith('{'):
                    # Insert on next line
                    result_lines.append('  const { t } = useLanguage();')
                    count += 1
        
        i += 1
    
    if count > 0:
        content = '\n'.join(result_lines)
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f"  Modified: {os.path.basename(filepath)} ({count} insertions)")
    
    return count


if __name__ == "__main__":
    # Files with errors
    files_with_errors = [
        "/home/ubuntu/piggy-code-review/client/src/pages/About.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/ComponentShowcase.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/ForgotPassword.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/Home.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/News.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/Quote.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Dashboard.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Profile.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Furniture.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Notes.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Packages.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Recipients.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Shipments.tsx",
        "/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Wallet.tsx",
    ]
    
    total = 0
    for f in files_with_errors:
        if os.path.exists(f):
            total += fix_file(f)
    
    print(f"\nTotal insertions: {total}")
