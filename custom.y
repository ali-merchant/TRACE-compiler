%{
#include <stdio.h>
int yylex(void);
void yyerror(const char *message);
%}

%define parse.error verbose
%locations

%union {
    int num;
    double real;
    int ch;
    char *str;
}

%token NUM REAL CHAR TEXT BOOL EVENT
%token YES NO
%token IF ELSE
%token SWITCH CASE DEFAULT
%token FOR WHILE DO
%token FN RETURN
%token READ WRITE

%token <str> IDENT
%token <num> INT_LIT
%token <real> REAL_LIT
%token <ch> CHAR_LIT
%token <str> TEXT_LIT

%token PLUS MINUS STAR SLASH PERCENT
%token GT LT GE LE EQ NE
%token AND OR NOT
%token ASSIGN
%token LPAREN RPAREN LBRACK RBRACK LBRACE RBRACE
%token SEMI COMMA COLON DOT

%start stub

%%

/* ===== Teammate 2: replace this placeholder. Do not edit the %token list above. ===== */
stub:
    %empty
    ;

%%

/* Bison calls this from the generated parser. trace does not link that
   parser while the grammar below is still the placeholder. */
void yyerror(const char *message) {
    (void)message;
}
