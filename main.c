#include "custom.tab.h"
#include "trace_lex.h"
#include "ast.h"
#include "sem.h"
#include "tac.h"
#include "opt.h"
#include "vm.h"

#ifdef TRACE_LINK_PARSER
extern int yyparse(void);
extern Program *trace_ast_root;
extern const char *trace_current_filename;
#endif

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Bison defines yylval and yylloc in custom.tab.c. The Makefile compiles
   this file with -DTRACE_LINK_PARSER and links custom.tab.c, so those
   symbols come from the parser. The fallback below is unused by that
   build. Defining the symbols in both places fails the link. */
#ifndef TRACE_LINK_PARSER
YYSTYPE yylval;
YYLTYPE yylloc;
#endif

static const char *token_name(int tok) {
    switch (tok) {
    case NUM: return "NUM";
    case REAL: return "REAL";
    case CHAR: return "CHAR";
    case TEXT: return "TEXT";
    case BOOL: return "BOOL";
    case EVENT: return "EVENT";
    case YES: return "YES";
    case NO: return "NO";
    case IF: return "IF";
    case ELSE: return "ELSE";
    case SWITCH: return "SWITCH";
    case CASE: return "CASE";
    case DEFAULT: return "DEFAULT";
    case FOR: return "FOR";
    case WHILE: return "WHILE";
    case DO: return "DO";
    case FN: return "FN";
    case RETURN: return "RETURN";
    case READ: return "READ";
    case WRITE: return "WRITE";
    case IDENT: return "IDENT";
    case INT_LIT: return "INT_LIT";
    case REAL_LIT: return "REAL_LIT";
    case CHAR_LIT: return "CHAR_LIT";
    case TEXT_LIT: return "TEXT_LIT";
    case PLUS: return "PLUS";
    case MINUS: return "MINUS";
    case STAR: return "STAR";
    case SLASH: return "SLASH";
    case PERCENT: return "PERCENT";
    case GT: return "GT";
    case LT: return "LT";
    case GE: return "GE";
    case LE: return "LE";
    case EQ: return "EQ";
    case NE: return "NE";
    case AND: return "AND";
    case OR: return "OR";
    case NOT: return "NOT";
    case ASSIGN: return "ASSIGN";
    case LPAREN: return "LPAREN";
    case RPAREN: return "RPAREN";
    case LBRACK: return "LBRACK";
    case RBRACK: return "RBRACK";
    case LBRACE: return "LBRACE";
    case RBRACE: return "RBRACE";
    case SEMI: return "SEMI";
    case COMMA: return "COMMA";
    case COLON: return "COLON";
    case DOT: return "DOT";
    default: return "?";
    }
}

static const char *fixed_spelling(int tok) {
    switch (tok) {
    case NUM: return "num";
    case REAL: return "real";
    case CHAR: return "char";
    case TEXT: return "text";
    case BOOL: return "bool";
    case EVENT: return "event";
    case YES: return "yes";
    case NO: return "no";
    case IF: return "if";
    case ELSE: return "else";
    case SWITCH: return "switch";
    case CASE: return "case";
    case DEFAULT: return "default";
    case FOR: return "for";
    case WHILE: return "while";
    case DO: return "do";
    case FN: return "fn";
    case RETURN: return "return";
    case READ: return "read";
    case WRITE: return "write";
    case PLUS: return "+";
    case MINUS: return "-";
    case STAR: return "*";
    case SLASH: return "/";
    case PERCENT: return "%";
    case GT: return ">";
    case LT: return "<";
    case GE: return ">=";
    case LE: return "<=";
    case EQ: return "==";
    case NE: return "!=";
    case AND: return "&&";
    case OR: return "||";
    case NOT: return "!";
    case ASSIGN: return "=";
    case LPAREN: return "(";
    case RPAREN: return ")";
    case LBRACK: return "[";
    case RBRACK: return "]";
    case LBRACE: return "{";
    case RBRACE: return "}";
    case SEMI: return ";";
    case COMMA: return ",";
    case COLON: return ":";
    case DOT: return ".";
    default: return NULL;
    }
}

static void emit_escaped_char(unsigned char c) {
    if (c == '\\' || c == '\'' || c == '"') {
        putchar('\\');
        putchar((char)c);
    } else if (c == '\n') {
        fputs("\\n", stdout);
    } else if (c == '\t') {
        fputs("\\t", stdout);
    } else if (c < 32 || c > 126) {
        printf("\\x%02x", c);
    } else {
        putchar((char)c);
    }
}

/* Keywords and operators print their source spelling. Numbers print the
   value, so a source 00 is printed as 0. %.17g is the real spelling used
   by the regression oracles. This driver frees identifier and string
   text because it does not keep it. The parser must store the pointer. */
static void print_token(int tok) {
    const char *fixed = fixed_spelling(tok);
    int line = yylloc.first_line;
    int col = yylloc.first_column;

    printf("%d:%d %s ", line, col, token_name(tok));
    if (fixed) {
        fputs(fixed, stdout);
    } else if (tok == IDENT) {
        fputs(yylval.str ? yylval.str : "", stdout);
        free(yylval.str);
        yylval.str = NULL;
    } else if (tok == INT_LIT) {
        printf("%d", yylval.num);
    } else if (tok == REAL_LIT) {
        printf("%.17g", yylval.real);
    } else if (tok == CHAR_LIT) {
        putchar('\'');
        emit_escaped_char((unsigned char)yylval.ch);
        putchar('\'');
    } else if (tok == TEXT_LIT) {
        const char *s = yylval.str ? yylval.str : "";
        putchar('"');
        while (*s) {
            emit_escaped_char((unsigned char)*s);
            s++;
        }
        putchar('"');
        free(yylval.str);
        yylval.str = NULL;
    }
    putchar('\n');
}

static Program *parse_program(const char *path) {
#ifdef TRACE_LINK_PARSER
    FILE *fp = fopen(path, "r");
    int status;
    trace_ast_root = NULL;
    if (!fp) {
        fprintf(stderr, "%s:1:1: lexical: cannot open file\n", path);
        return NULL;
    }
    trace_current_filename = path;
    trace_lexer_open(fp, path);
    status = yyparse();
    fclose(fp);
    if (trace_lexer_errors() != 0 || status != 0) {
        ast_free((Node *)trace_ast_root);
        trace_ast_root = NULL;
        return NULL;
    }
    return trace_ast_root;
#else
    (void)path;
    fprintf(stderr, "trace: parser is not linked\n");
    return NULL;
#endif
}

static int compile_program(const char *path, const char *flag) {
    Program *program = parse_program(path);
    SemResult *sem;
    TacProg *tac;
    VmImage *vm;
    int rc;
    if (!program) return 1;
    if (strcmp(flag, "--ast") == 0) {
        ast_print(program, stdout);
        ast_free((Node *)program);
        return 0;
    }
    sem = sem_analyze(program);
    if (sem->errors) {
        sem_free(sem);
        ast_free((Node *)program);
        return 1;
    }
    tac = tac_lower(program, sem);
    ast_free((Node *)program);
    if (strcmp(flag, "--tac") == 0) {
        tac_print(tac, stdout);
        tac_free(tac);
        sem_free(sem);
        return 0;
    }
    opt_run(tac, strcmp(flag, "--opt") == 0, stdout);
    if (strcmp(flag, "--opt") == 0) {
        tac_free(tac);
        sem_free(sem);
        return 0;
    }
    vm = vm_compile(tac, sem);
    tac_free(tac);
    sem_free(sem);
    if (strcmp(flag, "--asm") == 0) {
        vm_print(vm, stdout);
        vm_free(vm);
        return 0;
    }
    rc = vm_exec(vm);
    vm_free(vm);
    return rc;
}

static int dump_tokens(const char *path) {
    FILE *fp = fopen(path, "r");
    int tok;

    if (!fp) {
        fprintf(stderr, "%s:1:1: lexical: cannot open file\n", path);
        return 1;
    }
    trace_lexer_open(fp, path);
    while ((tok = yylex()) != 0) {
        print_token(tok);
    }
    fclose(fp);
    return trace_lexer_errors() == 0 ? 0 : 1;
}

int main(int argc, char **argv) {
    if (argc == 3 && strcmp(argv[1], "--tokens") == 0) {
        return dump_tokens(argv[2]);
    }
    if (argc == 3 && (strcmp(argv[1], "--ast") == 0 || strcmp(argv[1], "--tac") == 0 ||
                      strcmp(argv[1], "--opt") == 0 || strcmp(argv[1], "--asm") == 0 ||
                      strcmp(argv[1], "--run") == 0))
        return compile_program(argv[2], argv[1]);
    fprintf(stderr, "usage: trace --tokens FILE | --ast FILE | --tac FILE | --opt FILE | --asm FILE | --run FILE\n");
    return 2;
}
