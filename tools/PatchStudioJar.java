import java.nio.file.Files;
import java.nio.file.Path;
import jdk.internal.org.objectweb.asm.*;
import jdk.internal.org.objectweb.asm.tree.*;

public class PatchStudioJar implements Opcodes {
    private static final String RULES = "game/StudioJarRules";

    public static void main(String[] args) throws Exception {
        Path folder = Path.of(args[0]);
        Path rules = folder.resolve(RULES + ".class");
        ClassNode helper = new ClassNode();
        new ClassReader(Files.readAllBytes(rules)).accept(helper, ClassReader.SKIP_FRAMES);
        helper.version = V1_3;
        ClassWriter helperWriter = new ClassWriter(ClassWriter.COMPUTE_FRAMES);
        helper.accept(helperWriter);
        Files.write(rules, helperWriter.toByteArray());

        for (String owner : new String[]{"game/b", "game/d", "game/g", "game/h"}) {
            Path file = folder.resolve(owner + ".class");
            ClassNode model = new ClassNode();
            new ClassReader(Files.readAllBytes(file)).accept(model, 0);
            for (MethodNode method : model.methods) patch(owner, method);
            ClassWriter writer = new ClassWriter(ClassWriter.COMPUTE_MAXS);
            model.accept(writer);
            Files.write(file, writer.toByteArray());
        }
    }

    private static MethodInsnNode call(String name, String descriptor) {
        return new MethodInsnNode(INVOKESTATIC, RULES, name, descriptor, false);
    }

    private static FieldInsnNode table() {
        return new FieldInsnNode(GETSTATIC, "aq", "c", "[[[S");
    }

    private static AbstractInsnNode next(AbstractInsnNode instruction) {
        AbstractInsnNode cursor = instruction.getNext();
        while (cursor != null && cursor.getOpcode() < 0) cursor = cursor.getNext();
        return cursor;
    }

    private static AbstractInsnNode before(AbstractInsnNode instruction) {
        AbstractInsnNode cursor = instruction.getPrevious();
        while (cursor != null && cursor.getOpcode() < 0) cursor = cursor.getPrevious();
        return cursor;
    }

    private static void patch(String owner, MethodNode method) {
        InsnList code = method.instructions;
        if (owner.equals("game/b") && method.name.equals("F") && method.desc.equals("()[I")) {
            code.clear();
            method.tryCatchBlocks.clear();
            if (method.localVariables != null) method.localVariables.clear();
            code.add(table());
            for (String field : new String[]{"V", "T", "z"}) {
                code.add(new VarInsnNode(ALOAD, 0));
                code.add(new FieldInsnNode(GETFIELD, owner, field, field.equals("z") ? "[B" : "I"));
            }
            code.add(call("learn", "([[[SII[B)[I"));
            code.add(new InsnNode(ARETURN));
            return;
        }
        if (owner.equals("game/g") && method.name.equals("a") && (method.desc.equals("(BIB)V") || method.desc.equals("(BI)B"))) {
            InsnList entry = new InsnList();
            entry.add(new VarInsnNode(ILOAD, 1));
            entry.add(call("dexElement", "(I)I"));
            entry.add(new VarInsnNode(ISTORE, 1));
            code.insert(entry);
        }
        for (AbstractInsnNode instruction : code.toArray()) {
            if (owner.equals("game/g") && method.name.equals("a") &&
                (method.desc.equals("(IIBS[I)V") || method.desc.equals("(IIIBS[I)V")) &&
                instruction instanceof MethodInsnNode apply && apply.owner.equals("game/b") &&
                apply.name.equals("b") && apply.desc.equals("([I)V")) {
                InsnList gift = new InsnList();
                gift.add(new VarInsnNode(ILOAD, method.desc.equals("(IIBS[I)V") ? 1 : 2));
                gift.add(table());
                gift.add(call("giftSkills", "([II[[[S)[I"));
                code.insertBefore(apply, gift);
            }
            if (instruction instanceof FieldInsnNode field && field.getOpcode() == GETFIELD &&
                field.owner.equals("game/b") && field.name.equals("D") && field.desc.equals("B")) {
                AbstractInsnNode after = next(field);
                if (after instanceof TableSwitchInsnNode || after instanceof LookupSwitchInsnNode ||
                    owner.equals("game/d") && after instanceof IntInsnNode number && (number.operand == 63 || number.operand == 69)) {
                    InsnList alias = new InsnList();
                    alias.add(table());
                    alias.add(call("template", "(I[[[S)I"));
                    code.insert(field, alias);
                }
            }
            if (owner.equals("game/b") && method.name.equals("b") && method.desc.equals("(Lgame/b;)[I") &&
                instruction instanceof FieldInsnNode field && field.owner.equals("game/g") &&
                (field.name.equals("W") || field.name.equals("X")) && next(next(field)).getOpcode() == IALOAD) {
                code.insert(next(field), call("dexElement", "(I)I"));
            }
            if (owner.equals("game/h") && instruction instanceof IntInsnNode number &&
                (number.getOpcode() == SIPUSH && number.operand == 365 ||
                 number.getOpcode() == BIPUSH && number.operand == 94)) {
                AbstractInsnNode addition = next(number);
                while (addition != null && addition.getOpcode() != IADD) addition = next(addition);
                if (addition == null) continue;
                if (number.operand == 365 && next(addition) instanceof MethodInsnNode resolve &&
                    resolve.owner.equals("an") && resolve.name.equals("f")) {
                    code.remove(number);
                    code.insertBefore(addition, table());
                    code.set(addition, call("label", "(I[[[S)I"));
                } else if (number.operand == 94 && next(addition) instanceof MethodInsnNode draw && draw.owner.equals("m")) {
                    code.insertBefore(addition, call("dexElement", "(I)I"));
                }
            }
            if (owner.equals("game/b") && method.name.equals("G") && method.desc.equals("()V") &&
                instruction instanceof MethodInsnNode learn && learn.owner.equals("game/b") && learn.name.equals("F")
                && learn.desc.equals("()[I")) code.insert(learn, call("orEmpty", "([I)[I"));
            if (owner.equals("game/b") && method.name.equals("G") && method.desc.equals("()V") &&
                instruction.getOpcode() == IMUL && before(instruction) instanceof IntInsnNode factor && factor.operand == 10) {
                InsnList starter = new InsnList();
                starter.add(new InsnNode(POP));
                starter.add(new VarInsnNode(ALOAD, 0));
                starter.add(new FieldInsnNode(GETFIELD, "game/b", "V", "I"));
                starter.add(table());
                starter.add(call("starter", "(I[[[S)I"));
                code.insertBefore(factor, starter);
                code.remove(factor);
                code.remove(instruction);
            }
            if (owner.equals("game/d") && method.name.equals("m") && method.desc.equals("(I)V") &&
                instruction.getOpcode() == IMUL && before(instruction) instanceof IntInsnNode factor && factor.operand == 10) {
                InsnList starter = new InsnList();
                starter.add(new InsnNode(POP));
                starter.add(new InsnNode(DUP));
                starter.add(new MethodInsnNode(INVOKEVIRTUAL, "game/b", "q", "()I", false));
                starter.add(table());
                starter.add(call("starter", "(I[[[S)I"));
                code.insertBefore(factor, starter);
                code.remove(factor);
                code.remove(instruction);
            }
            if (owner.equals("game/b") && (method.name.equals("T") || method.name.equals("y")) &&
                method.desc.endsWith(")Ljava/lang/String;") && instruction.getOpcode() == AALOAD &&
                next(instruction).getOpcode() == ARETURN) {
                InsnList label = new InsnList();
                label.add(new InsnNode(SWAP));
                label.add(new InsnNode(POP));
                label.add(table());
                label.add(call("label", "(I[[[S)I"));
                label.add(new MethodInsnNode(INVOKESTATIC, "an", "f", "(I)Ljava/lang/String;", false));
                code.insertBefore(instruction, label);
                code.remove(instruction);
            }
            if (owner.equals("game/h") && instruction.getOpcode() == IMUL && before(instruction) instanceof IntInsnNode factor &&
                factor.operand == 10 && before(factor) instanceof InsnNode readElement && readElement.getOpcode() == SALOAD &&
                before(readElement).getOpcode() == ICONST_1 && before(before(readElement)).getOpcode() == AALOAD &&
                next(instruction) instanceof VarInsnNode store && store.getOpcode() == ISTORE) {
                // The egg UI seeds a new pet from its species. Retain the species ID already loaded in the method.
                AbstractInsnNode species = before(before(before(readElement)));
                if (species instanceof VarInsnNode load && load.getOpcode() == ILOAD) {
                    InsnList starter = new InsnList();
                    starter.add(new InsnNode(POP));
                    starter.add(new VarInsnNode(ILOAD, load.var));
                    starter.add(table());
                    starter.add(call("starter", "(I[[[S)I"));
                    code.insertBefore(factor, starter);
                    code.remove(factor);
                    code.remove(instruction);
                }
            }
        }
    }
}
