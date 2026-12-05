import java.nio.file.Files;
import java.nio.file.Path;
import jdk.internal.org.objectweb.asm.*;
import jdk.internal.org.objectweb.asm.tree.*;

public class PatchStudioQuest implements Opcodes {
    private static final String EVENT = "game/c";
    private static final String PLAYER = "game/g";
    private static final String PET = "game/b";
    private static final String CHECK = "(Lgame/g;ILad;)Z";

    public static void main(String[] args) throws Exception {
        Path file = Path.of(args[0]);
        ClassNode model = new ClassNode();
        new ClassReader(Files.readAllBytes(file)).accept(model, 0);
        int changes = 0;
        for (MethodNode method : model.methods) {
            if (!method.name.equals("b") || !method.desc.equals("()V")) continue;
            for (AbstractInsnNode instruction : method.instructions.toArray()) {
                if (instruction instanceof MethodInsnNode call && call.owner.equals(PLAYER) &&
                    call.name.equals("k") && call.desc.equals("(I)Z")) {
                    method.instructions.insertBefore(call, new VarInsnNode(ALOAD, 3));
                    method.instructions.set(call, new MethodInsnNode(INVOKESTATIC, EVENT, "studioQuestBlocked", CHECK, false));
                    changes++;
                }
            }
        }
        if (changes != 1) throw new IllegalStateException("Unexpected native quest trigger: " + changes);
        model.methods.add(questGate());
        ClassWriter writer = new ClassWriter(ClassWriter.COMPUTE_MAXS);
        model.accept(writer);
        Files.write(file, writer.toByteArray());
    }

    private static MethodNode questGate() {
        MethodNode method = new MethodNode(ACC_PRIVATE | ACC_STATIC, "studioQuestBlocked", CHECK, null, null);
        Label inspect = new Label(), requirement = new Label(), capacity = new Label();
        Label loop = new Label(), advance = new Label(), blocked = new Label(), allowed = new Label();
        method.visitVarInsn(ALOAD, 0);
        method.visitVarInsn(ILOAD, 1);
        method.visitMethodInsn(INVOKEVIRTUAL, PLAYER, "k", "(I)Z", false);
        method.visitJumpInsn(IFEQ, inspect);
        method.visitJumpInsn(GOTO, blocked);
        method.visitLabel(inspect);
        method.visitVarInsn(ALOAD, 2);
        method.visitMethodInsn(INVOKEVIRTUAL, "ad", "b", "()[S", false);
        method.visitVarInsn(ASTORE, 3);
        method.visitVarInsn(ALOAD, 3);
        method.visitInsn(ARRAYLENGTH);
        method.visitIntInsn(BIPUSH, 6);
        method.visitJumpInsn(IF_ICMPGE, requirement);
        method.visitJumpInsn(GOTO, allowed);
        method.visitLabel(requirement);
        method.visitVarInsn(ALOAD, 3);
        method.visitInsn(ICONST_4);
        method.visitInsn(SALOAD);
        method.visitVarInsn(ISTORE, 4);
        method.visitVarInsn(ILOAD, 4);
        method.visitJumpInsn(IFLT, capacity);
        method.visitInsn(ICONST_0);
        method.visitVarInsn(ISTORE, 5);
        method.visitLabel(loop);
        method.visitVarInsn(ILOAD, 5);
        method.visitVarInsn(ALOAD, 0);
        method.visitFieldInsn(GETFIELD, PLAYER, "A", "I");
        method.visitJumpInsn(IF_ICMPGE, blocked);
        method.visitVarInsn(ALOAD, 0);
        method.visitFieldInsn(GETFIELD, PLAYER, "z", "[Lgame/b;");
        method.visitVarInsn(ILOAD, 5);
        method.visitInsn(AALOAD);
        method.visitMethodInsn(INVOKEVIRTUAL, PET, "q", "()I", false);
        method.visitVarInsn(ILOAD, 4);
        method.visitJumpInsn(IF_ICMPNE, advance);
        method.visitVarInsn(ALOAD, 0);
        method.visitVarInsn(ILOAD, 5);
        method.visitMethodInsn(INVOKEVIRTUAL, PLAYER, "o", "(I)Z", false);
        method.visitJumpInsn(IFNE, allowed);
        method.visitJumpInsn(GOTO, blocked);
        method.visitLabel(advance);
        method.visitIincInsn(5, 1);
        method.visitJumpInsn(GOTO, loop);
        method.visitLabel(capacity);
        method.visitVarInsn(ALOAD, 3);
        method.visitInsn(ICONST_5);
        method.visitInsn(SALOAD);
        method.visitJumpInsn(IFEQ, allowed);
        method.visitVarInsn(ALOAD, 0);
        method.visitMethodInsn(INVOKEVIRTUAL, PLAYER, "y", "()B", false);
        method.visitInsn(ICONST_2);
        method.visitJumpInsn(IF_ICMPNE, allowed);
        method.visitLabel(blocked);
        method.visitInsn(ICONST_1);
        method.visitInsn(IRETURN);
        method.visitLabel(allowed);
        method.visitInsn(ICONST_0);
        method.visitInsn(IRETURN);
        method.visitMaxs(0, 0);
        method.visitEnd();
        return method;
    }
}
