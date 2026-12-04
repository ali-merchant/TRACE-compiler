#include "tac.h"
#include "custom.tab.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int is_temp(const char *name) {
    const char *dot;
    if (!name) return 0;
    dot = strrchr(name, '.');
    if (!dot || dot[1] != 't') return 0;
    if (!dot[2]) return 0;
    for (const char *p = dot + 2; *p; p++) {
        if (*p < '0' || *p > '9') return 0;
    }
    return 1;
}

static char *render_op(const Operand *o) {
    char buf[128];
    switch (o->kind) {
    case OPND_NAME: snprintf(buf, sizeof buf, "n:%s", o->name ? o->name : ""); break;
    case OPND_NUM: snprintf(buf, sizeof buf, "i:%d", o->num); break;
    case OPND_REAL: snprintf(buf, sizeof buf, "r:%.17g", o->real); break;
    case OPND_CHAR: snprintf(buf, sizeof buf, "c:%d", o->ch); break;
    case OPND_TEXT: snprintf(buf, sizeof buf, "s:%s", o->text ? o->text : ""); break;
    case OPND_BOOL: snprintf(buf, sizeof buf, "b:%d", o->boolean); break;
    case OPND_EVENT: snprintf(buf, sizeof buf, "e:%d,%d,%d,%d", o->ev_id, o->ev_seq, o->ev_pid, o->ev_parent); break;
    default: snprintf(buf, sizeof buf, "-"); break;
    }
    return strdup(buf);
}

static const char *def_name(const Instr *in) {
    switch (in->op) {
    case TAC_COPY: case TAC_BIN: case TAC_UN: case TAC_LOAD: case TAC_FIELD:
    case TAC_CALL: case TAC_READ:
        return in->dst.kind == OPND_NAME ? in->dst.name : NULL;
    default:
        return NULL;
    }
}

static void each_value(Instr *in, void (*fn)(Operand *, void *), void *ctx) {
    switch (in->op) {
    case TAC_COPY: case TAC_UN: case TAC_PARAM: case TAC_RET: case TAC_IFZ: case TAC_WRITE:
        fn(&in->a, ctx); break;
    case TAC_BIN: case TAC_STORE:
        fn(&in->a, ctx); fn(&in->b, ctx); break;
    case TAC_LOAD:
        fn(&in->b, ctx); break;
    default: break;
    }
}

static int both_lit(const Operand *a, const Operand *b) {
    return a->kind != OPND_NONE && a->kind != OPND_NAME && b->kind != OPND_NONE && b->kind != OPND_NAME;
}

static int as_bool(const Operand *o) {
    if (o->kind == OPND_BOOL) return o->boolean ? 1 : 0;
    if (o->kind == OPND_NUM) return o->num != 0;
    return 0;
}

static int cmp_op(int op, double x, double y) {
    switch (op) {
    case LT: return x < y;
    case GT: return x > y;
    case LE: return x <= y;
    case GE: return x >= y;
    case EQ: return x == y;
    case NE: return x != y;
    default: return 0;
    }
}

static int fold_into(Operand *dst, int op, const Operand *a, const Operand *b, int unary) {
    Operand out;
    memset(&out, 0, sizeof out);
    if (unary) {
        if (op == NOT && (a->kind == OPND_BOOL || a->kind == OPND_NUM)) {
            out.kind = OPND_BOOL;
            out.boolean = !as_bool(a);
        } else if ((op == MINUS || op == PLUS) && a->kind == OPND_NUM) {
            out.kind = OPND_NUM;
            out.num = op == MINUS ? -a->num : a->num;
        } else if ((op == MINUS || op == PLUS) && a->kind == OPND_REAL) {
            out.kind = OPND_REAL;
            out.real = op == MINUS ? -a->real : a->real;
        } else return 0;
    } else if (op == PLUS && a->kind == OPND_TEXT && b->kind == OPND_TEXT) {
        size_t n = strlen(a->text ? a->text : "") + strlen(b->text ? b->text : "");
        char *s = malloc(n + 1);
        if (!s) return 0;
        snprintf(s, n + 1, "%s%s", a->text ? a->text : "", b->text ? b->text : "");
        out.kind = OPND_TEXT;
        out.text = s;
    } else if (op == AND || op == OR) {
        int av = as_bool(a), bv = as_bool(b);
        out.kind = OPND_BOOL;
        out.boolean = op == AND ? (av && bv) : (av || bv);
    } else if ((a->kind == OPND_NUM || a->kind == OPND_REAL) && (b->kind == OPND_NUM || b->kind == OPND_REAL)) {
        int real = a->kind == OPND_REAL || b->kind == OPND_REAL;
        double x = a->kind == OPND_REAL ? a->real : a->num;
        double y = b->kind == OPND_REAL ? b->real : b->num;
        if ((op == SLASH || op == PERCENT) && y == 0.0) return 0;
        if (op == PERCENT && real) return 0;
        if (op == LT || op == GT || op == LE || op == GE || op == EQ || op == NE) {
            out.kind = OPND_BOOL;
            out.boolean = cmp_op(op, x, y);
        } else if (!real && a->kind == OPND_NUM && b->kind == OPND_NUM) {
            int xi = a->num, yi = b->num, r = 0;
            if (op == PLUS) r = xi + yi;
            else if (op == MINUS) r = xi - yi;
            else if (op == STAR) r = xi * yi;
            else if (op == SLASH) r = xi / yi;
            else if (op == PERCENT) r = xi % yi;
            else return 0;
            out.kind = OPND_NUM;
            out.num = r;
        } else {
            double r = 0;
            if (op == PLUS) r = x + y;
            else if (op == MINUS) r = x - y;
            else if (op == STAR) r = x * y;
            else if (op == SLASH) r = x / y;
            else return 0;
            out.kind = OPND_REAL;
            out.real = r;
        }
    } else if ((op == EQ || op == NE) && a->kind == b->kind) {
        int same = 0;
        if (a->kind == OPND_CHAR) same = a->ch == b->ch;
        else if (a->kind == OPND_BOOL) same = a->boolean == b->boolean;
        else if (a->kind == OPND_TEXT) same = strcmp(a->text ? a->text : "", b->text ? b->text : "") == 0;
        else return 0;
        out.kind = OPND_BOOL;
        out.boolean = op == EQ ? same : !same;
    } else return 0;
    tac_operand_clear(dst);
    *dst = out;
    return 1;
}

static void pass_fold(TacProg *p) {
    for (int i = 0; i < p->n; i++) {
        Instr *in = &p->code[i];
        Operand lit;
        memset(&lit, 0, sizeof lit);
        if (in->op == TAC_UN && in->a.kind != OPND_NAME && in->a.kind != OPND_NONE) {
            if (!fold_into(&lit, in->oper, &in->a, NULL, 1)) continue;
            tac_operand_clear(&in->a);
            tac_operand_clear(&in->b);
            in->op = TAC_COPY;
            in->a = lit;
            in->oper = 0;
        } else if (in->op == TAC_BIN && both_lit(&in->a, &in->b)) {
            if (!fold_into(&lit, in->oper, &in->a, &in->b, 0)) continue;
            tac_operand_clear(&in->a);
            tac_operand_clear(&in->b);
            in->op = TAC_COPY;
            in->a = lit;
            in->oper = 0;
        }
    }
}

typedef struct MapEnt {
    char *name;
    Operand lit;
    int defs;
    int def_at;
    struct MapEnt *next;
} MapEnt;

static MapEnt *count_def(MapEnt *m, const char *name, int at, int is_lit, const Operand *lit) {
    MapEnt *e;
    for (e = m; e; e = e->next) if (strcmp(e->name, name) == 0) break;
    if (!e) {
        e = calloc(1, sizeof *e);
        e->name = strdup(name);
        e->next = m;
        m = e;
    }
    e->defs++;
    if (e->defs == 1 && is_lit) {
        e->lit = tac_clone(lit);
        e->def_at = at;
    }
    return m;
}

static void free_map(MapEnt *m) {
    while (m) {
        MapEnt *n = m->next;
        free(m->name);
        tac_operand_clear(&m->lit);
        free(m);
        m = n;
    }
}

typedef struct Rep {
    MapEnt *map;
    int at;
} Rep;

static void replace_one(Operand *o, void *ctx) {
    Rep *r = ctx;
    MapEnt *e;
    if (o->kind != OPND_NAME || !o->name) return;
    for (e = r->map; e; e = e->next) {
        if (e->defs == 1 && e->lit.kind != OPND_NONE && e->def_at < r->at && strcmp(e->name, o->name) == 0) {
            tac_operand_clear(o);
            *o = tac_clone(&e->lit);
            return;
        }
    }
}

static void pass_const_prop(TacProg *p) {
    MapEnt *m = NULL;
    for (int i = 0; i < p->n; i++) {
        const char *d = def_name(&p->code[i]);
        if (!d) continue;
        int lit = p->code[i].op == TAC_COPY && p->code[i].a.kind != OPND_NAME && p->code[i].a.kind != OPND_NONE;
        m = count_def(m, d, i, lit, &p->code[i].a);
    }
    for (int i = 0; i < p->n; i++) {
        Rep r = {m, i};
        each_value(&p->code[i], replace_one, &r);
    }
    free_map(m);
}

static void pass_copy_prop(TacProg *p) {
    int *leader = calloc((size_t)(p->n + 1), sizeof *leader);
    if (p->n) leader[0] = 1;
    for (int i = 0; i < p->n; i++) {
        if (p->code[i].op == TAC_LABEL) leader[i] = 1;
        if (p->code[i].op == TAC_GOTO || p->code[i].op == TAC_IFZ || p->code[i].op == TAC_RET)
            if (i + 1 <= p->n) leader[i + 1] = 1;
    }
    typedef struct Alias { char *dst; char *src; struct Alias *next; } Alias;
    for (int b = 0; b < p->n; b++) {
        Alias *al = NULL;
        int end;
        if (!leader[b]) continue;
        end = b;
        while (end + 1 < p->n && !leader[end + 1]) end++;
        for (int i = b; i <= end; i++) {
            Instr *in = &p->code[i];
            Operand *slots[2];
            int ns = 0;
            if (in->op == TAC_COPY || in->op == TAC_UN || in->op == TAC_PARAM || in->op == TAC_RET ||
                in->op == TAC_IFZ || in->op == TAC_WRITE) slots[ns++] = &in->a;
            else if (in->op == TAC_BIN || in->op == TAC_STORE) { slots[ns++] = &in->a; slots[ns++] = &in->b; }
            else if (in->op == TAC_LOAD) slots[ns++] = &in->b;
            for (int k = 0; k < ns; k++) {
                if (slots[k]->kind != OPND_NAME) continue;
                for (Alias *a = al; a; a = a->next) {
                    if (strcmp(a->dst, slots[k]->name) == 0) {
                        free(slots[k]->name);
                        slots[k]->name = strdup(a->src);
                        break;
                    }
                }
            }
            const char *d = def_name(in);
            if (d) {
                Alias **pp = &al;
                while (*pp) {
                    if (strcmp((*pp)->dst, d) == 0 || strcmp((*pp)->src, d) == 0) {
                        Alias *dead = *pp;
                        *pp = dead->next;
                        free(dead->dst);
                        free(dead->src);
                        free(dead);
                    } else pp = &(*pp)->next;
                }
                if (in->op == TAC_COPY && in->a.kind == OPND_NAME && in->a.name) {
                    Alias *a = calloc(1, sizeof *a);
                    a->dst = strdup(d);
                    a->src = strdup(in->a.name);
                    a->next = al;
                    al = a;
                }
            }
        }
        while (al) {
            Alias *n = al->next;
            free(al->dst);
            free(al->src);
            free(al);
            al = n;
        }
    }
    free(leader);
}

static void pass_cse(TacProg *p) {
    int *leader = calloc((size_t)(p->n + 1), sizeof *leader);
    if (p->n) leader[0] = 1;
    for (int i = 0; i < p->n; i++) {
        if (p->code[i].op == TAC_LABEL) leader[i] = 1;
        if (p->code[i].op == TAC_GOTO || p->code[i].op == TAC_IFZ || p->code[i].op == TAC_RET)
            if (i + 1 <= p->n) leader[i + 1] = 1;
    }
    typedef struct Cse { char *key; char *dst; struct Cse *next; } Cse;
    for (int b = 0; b < p->n; b++) {
        Cse *cs = NULL;
        int end;
        if (!leader[b]) continue;
        end = b;
        while (end + 1 < p->n && !leader[end + 1]) end++;
        for (int i = b; i <= end; i++) {
            Instr *in = &p->code[i];
            const char *d = def_name(in);
            if (d) {
                Cse **pp = &cs;
                while (*pp) {
                    if (strstr((*pp)->key, d)) {
                        Cse *dead = *pp;
                        *pp = dead->next;
                        free(dead->key);
                        free(dead->dst);
                        free(dead);
                    } else pp = &(*pp)->next;
                }
            }
            if (in->op == TAC_BIN) {
                char *ra = render_op(&in->a);
                char *rb = render_op(&in->b);
                char key[256];
                snprintf(key, sizeof key, "%d|%s|%s", in->oper, ra, rb);
                free(ra);
                free(rb);
                Cse *found = NULL;
                for (Cse *c = cs; c; c = c->next) if (strcmp(c->key, key) == 0) found = c;
                if (found && d) {
                    tac_operand_clear(&in->a);
                    tac_operand_clear(&in->b);
                    in->op = TAC_COPY;
                    in->a = (Operand){0};
                    in->a.kind = OPND_NAME;
                    in->a.name = strdup(found->dst);
                    in->oper = 0;
                } else if (d) {
                    Cse *c = calloc(1, sizeof *c);
                    c->key = strdup(key);
                    c->dst = strdup(d);
                    c->next = cs;
                    cs = c;
                }
            }
        }
        while (cs) {
            Cse *n = cs->next;
            free(cs->key);
            free(cs->dst);
            free(cs);
            cs = n;
        }
    }
    free(leader);
}

static int uses_name(const Instr *in, const char *name) {
    const Operand *ops[] = {&in->dst, &in->a, &in->b};
    for (int i = 0; i < 3; i++) {
        if (ops[i]->kind == OPND_NAME && ops[i]->name && strcmp(ops[i]->name, name) == 0) {
            if (i == 0 && def_name(in) && strcmp(def_name(in), name) == 0) continue;
            return 1;
        }
    }
    if (in->op == TAC_LOAD || in->op == TAC_FIELD || in->op == TAC_STORE) {
        if (in->op != TAC_STORE && in->a.kind == OPND_NAME && in->a.name && strcmp(in->a.name, name) == 0) return 1;
        if (in->op == TAC_STORE && in->dst.kind == OPND_NAME && in->dst.name && strcmp(in->dst.name, name) == 0) return 1;
    }
    return 0;
}

static int pure_def(const Instr *in) {
    return in->op == TAC_COPY || in->op == TAC_BIN || in->op == TAC_UN || in->op == TAC_LOAD || in->op == TAC_FIELD;
}

static void erase_at(TacProg *p, int i) {
    Instr *in = &p->code[i];
    tac_operand_clear(&in->dst);
    tac_operand_clear(&in->a);
    tac_operand_clear(&in->b);
    free(in->label);
    free(in->field);
    free(in->call_name);
    memmove(&p->code[i], &p->code[i + 1], (size_t)(p->n - i - 1) * sizeof *p->code);
    p->n--;
}

static void pass_dead(TacProg *p) {
    int changed = 1;
    while (changed) {
        changed = 0;
        for (int i = 0; i < p->n; i++) {
            const char *d = def_name(&p->code[i]);
            int used = 0;
            if (!d || !is_temp(d) || !pure_def(&p->code[i])) continue;
            for (int j = 0; j < p->n; j++) {
                if (j != i && uses_name(&p->code[j], d)) used = 1;
            }
            if (!used) {
                erase_at(p, i);
                changed = 1;
                break;
            }
        }
    }
    for (int i = 0; i < p->n; i++) {
        const char *d = def_name(&p->code[i]);
        if (!d || is_temp(d) || p->code[i].op != TAC_COPY) continue;
        for (int j = i + 1; j < p->n; j++) {
            if (p->code[j].op == TAC_CALL || p->code[j].op == TAC_LABEL || p->code[j].op == TAC_GOTO ||
                p->code[j].op == TAC_IFZ || p->code[j].op == TAC_RET) break;
            if (uses_name(&p->code[j], d)) break;
            if (p->code[j].op == TAC_COPY && def_name(&p->code[j]) && strcmp(def_name(&p->code[j]), d) == 0) {
                erase_at(p, i);
                i--;
                break;
            }
        }
    }
}

static int label_at(const TacProg *p, const char *name) {
    for (int i = 0; i < p->n; i++) {
        if (p->code[i].op == TAC_LABEL && p->code[i].label && strcmp(p->code[i].label, name) == 0) return i;
    }
    return -1;
}

static int defined_in(const TacProg *p, int lo, int hi, const char *name) {
    for (int i = lo; i <= hi && i < p->n; i++) {
        const char *d = def_name(&p->code[i]);
        if (d && name && strcmp(d, name) == 0) return 1;
        if (p->code[i].op == TAC_STORE && p->code[i].dst.kind == OPND_NAME && name &&
            p->code[i].dst.name && strcmp(p->code[i].dst.name, name) == 0) return 1;
    }
    return 0;
}

static int invariant_op(const Operand *o, const TacProg *p, int lo, int hi) {
    if (o->kind == OPND_NONE) return 1;
    if (o->kind != OPND_NAME) return 1;
    return !defined_in(p, lo, hi, o->name);
}

static void pass_loop(TacProg *p) {
    for (int iter = 0; iter < 8; iter++) {
        int from = -1, to = -1;
        for (int i = 0; i < p->n && from < 0; i++) {
            int target;
            if (p->code[i].op != TAC_GOTO || !p->code[i].label) continue;
            target = label_at(p, p->code[i].label);
            if (target < 0 || target >= i) continue;
            for (int j = i; j >= target; j--) {
                Instr *in = &p->code[j];
                const char *d = def_name(in);
                if (in->op != TAC_BIN && in->op != TAC_UN) continue;
                if (!d || !is_temp(d)) continue;
                if (!invariant_op(&in->a, p, target, i) || !invariant_op(&in->b, p, target, i)) continue;
                if (in->a.kind == OPND_NAME && in->a.name && strcmp(in->a.name, d) == 0) continue;
                from = j;
                to = target;
                break;
            }
        }
        if (from < 0) break;
        {
            Instr moved = p->code[from];
            Instr *fresh = calloc((size_t)p->n, sizeof *fresh);
            int w = 0;
            for (int i = 0; i < p->n; i++) {
                if (i == to) fresh[w++] = moved;
                if (i == from) continue;
                fresh[w++] = p->code[i];
            }
            free(p->code);
            p->code = fresh;
        }
    }
}

static void pass_peephole(TacProg *p) {
    for (int i = 0; i < p->n; i++) {
        Instr *in = &p->code[i];
        if (in->op == TAC_COPY && in->dst.kind == OPND_NAME && in->a.kind == OPND_NAME &&
            in->dst.name && in->a.name && strcmp(in->dst.name, in->a.name) == 0) {
            erase_at(p, i);
            i--;
            continue;
        }
        if (in->op == TAC_BIN && in->b.kind == OPND_NUM &&
            ((in->oper == PLUS && in->b.num == 0) || (in->oper == MINUS && in->b.num == 0) ||
             (in->oper == STAR && in->b.num == 1))) {
            tac_operand_clear(&in->b);
            in->op = TAC_COPY;
            in->oper = 0;
        }
    }
}

static void dump(const char *title, const TacProg *p, FILE *out) {
    fprintf(out, "=== %s ===\n", title);
    tac_print(p, out);
}

void opt_run(TacProg *prog, int dump_passes, FILE *out) {
    static const char *names[] = {
        "basic blocks", "constant folding", "constant propagation", "copy propagation",
        "common subexpressions", "dead code", "loop-invariant code", "peephole"
    };
    void (*passes[])(TacProg *) = {
        NULL, pass_fold, pass_const_prop, pass_copy_prop, pass_cse, pass_dead, pass_loop, pass_peephole
    };
    if (!prog) return;
    for (int i = 0; i < 8; i++) {
        if (dump_passes) dump(names[i], prog, out);
        if (passes[i]) passes[i](prog);
        if (dump_passes) {
            fprintf(out, "=== %s after ===\n", names[i]);
            tac_print(prog, out);
        }
    }
}
